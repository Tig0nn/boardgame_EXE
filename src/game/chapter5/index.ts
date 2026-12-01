import type { ChapterRunState, ChapterScenario } from '../chapter-runtime.ts'
import { commitChapterDecision, continueChapterRun, createChapterRun, cumulativeProfit, makeScenario, scaleByBasisPoints } from '../chapter-runtime.ts'

const STARTING_CASH = 300_000_000
const SCENARIOS = [
  ['Chọn nguồn vốn', 'Mỗi nguồn vốn có chi phí, rủi ro và ảnh hưởng khác nhau đến quyền sở hữu.'],
  ['Mở rộng có điều kiện', 'Nhu cầu tăng không đồng nghĩa mọi điểm bán mới đều có lãi.'],
  ['Đối tác chiến lược', 'Nguồn vốn cổ phần có thể mang thêm năng lực nhưng làm thay đổi tỷ lệ sở hữu.'],
  ['Đánh giá cuối kỳ', 'So sánh giá trị doanh nghiệp, nợ, dòng tiền và phần sở hữu còn lại.'],
] as const
const OPTIONS = [
  { id: 'organic', title: 'Tăng trưởng từ dòng tiền', detail: 'Mở rộng chậm hơn, không phát sinh nợ hay pha loãng.' },
  { id: 'debt', title: 'Dùng vốn vay', detail: 'Tăng vốn triển khai nhưng phát sinh nghĩa vụ nợ.' },
  { id: 'equity', title: 'Gọi vốn cổ phần', detail: 'Nhận tiền và năng lực đối tác, đổi lại một phần sở hữu.' },
]

function scenario(seed: string, round: number): ChapterScenario {
  const [title, description] = SCENARIOS[round - 1]
  return makeScenario('chapter-5', seed, round, { title, description }, { demand: [8_000, 13_000], cost: [9_000, 12_000], shock: [-1_000, 1_500] })
}

export function createChapter5Run(seed = 'patient-growth-2026', overrides?: { startingCash?: number; initialDebt?: number }): ChapterRunState {
  const startingCash = Number.isFinite(overrides?.startingCash) ? Math.max(0, Math.round(overrides!.startingCash!)) : STARTING_CASH
  const initialDebt = Number.isFinite(overrides?.initialDebt) ? Math.max(0, Math.round(overrides!.initialDebt!)) : 60_000_000
  return createChapterRun('chapter-5', seed, startingCash, { ownershipBps: 10_000, companyValue: 400_000_000, growthIndex: 0, capitalRaised: 0 }, scenario(seed, 1), OPTIONS, initialDebt)
}

export function chooseChapter5(state: ChapterRunState, decisionId: string): ChapterRunState {
  if (state.chapterId !== 'chapter-5') return state
  return commitChapterDecision(state, decisionId, current => {
    const plans = {
      organic: { revenue: 70_000_000, costs: 52_000_000, cash: 0, debt: 0, dilution: 0, growth: 7, valuation: 30_000_000 },
      debt: { revenue: 105_000_000, costs: 83_000_000, cash: 35_000_000, debt: 35_000_000, dilution: 0, growth: 12, valuation: 45_000_000 },
      equity: { revenue: 120_000_000, costs: 91_000_000, cash: 70_000_000, debt: 0, dilution: 500, growth: 16, valuation: 60_000_000 },
    } as const
    const plan = plans[decisionId as keyof typeof plans]
    if (!plan) return { revenue: 0, operatingCosts: 0, insight: 'Lựa chọn không hợp lệ.', metrics: current.metrics }
    const revenue = scaleByBasisPoints(plan.revenue, current.scenario.demandBps)
    const costs = scaleByBasisPoints(plan.costs, current.scenario.costBps)
    return {
      revenue,
      operatingCosts: costs,
      cashDelta: plan.cash,
      debtDelta: plan.debt,
      metrics: {
        ownershipBps: Math.max(0, current.metrics.ownershipBps - plan.dilution),
        companyValue: Math.max(0, current.metrics.companyValue + plan.valuation + revenue - costs),
        growthIndex: current.metrics.growthIndex + plan.growth,
        capitalRaised: current.metrics.capitalRaised + plan.cash,
      },
      insight: decisionId === 'equity'
        ? 'Vốn cổ phần không tạo lịch trả nợ nhưng làm thay đổi tỷ lệ sở hữu của nhà sáng lập.'
        : decisionId === 'debt'
          ? 'Vốn vay giữ nguyên quyền sở hữu nhưng cần dòng tiền tương lai để trả nợ.'
          : 'Tăng trưởng hữu cơ giữ quyền sở hữu nhưng giới hạn tốc độ mở rộng theo dòng tiền.',
    }
  })
}

export function advanceChapter5(state: ChapterRunState): ChapterRunState {
  if (state.chapterId !== 'chapter-5') return state
  return continueChapterRun(state, round => scenario(state.seed, round), OPTIONS, current =>
    cumulativeProfit(current) >= 0 && current.cash >= 200_000_000 && current.debt <= 180_000_000 && current.metrics.ownershipBps >= 6_500 && current.metrics.companyValue >= 500_000_000 ? 'won' : 'survived')
}
