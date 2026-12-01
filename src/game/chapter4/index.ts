import type { ChapterRunState, ChapterScenario } from '../chapter-runtime.ts'
import { commitChapterDecision, continueChapterRun, createChapterRun, makeScenario, scaleByBasisPoints } from '../chapter-runtime.ts'

const STARTING_CASH = 80_000_000
const DEBT_LIMIT = 120_000_000
const SCENARIOS = [
  ['Lạm phát tăng', 'Chi phí vận hành tăng nhanh hơn dự kiến; tiền mặt có giá trị phòng thủ.'],
  ['Lãi suất đổi chiều', 'Chi phí vay và định giá tài sản cùng chịu áp lực.'],
  ['Nhu cầu suy yếu', 'Doanh thu thị trường giảm; cần phân biệt tài sản thanh khoản và tài sản dài hạn.'],
  ['Thanh khoản cuối kỳ', 'Ưu tiên nghĩa vụ đến hạn trước quyết định tăng trưởng mới.'],
] as const
const OPTIONS = [
  { id: 'liquidity', title: 'Giữ thanh khoản', detail: 'Giảm mức tiếp xúc thị trường và giữ tiền cho nghĩa vụ.' },
  { id: 'hedge', title: 'Phòng vệ có chi phí', detail: 'Trả chi phí bảo vệ để giảm tác động cú sốc.' },
  { id: 'recovery', title: 'Đặt cược hồi phục', detail: 'Tăng tiếp xúc và vay thêm; kết quả phụ thuộc nhịp hồi phục của thị trường.' },
]

function scenario(seed: string, round: number): ChapterScenario {
  const [title, description] = SCENARIOS[round - 1]
  return makeScenario('chapter-4', seed, round, { title, description }, { demand: [7_000, 12_000], cost: [10_000, 13_000], shock: [-2_000, 1_500] })
}

export function createChapter4Run(seed = 'liquidity-shock-2026', overrides?: { startingCash?: number; initialDebt?: number }): ChapterRunState {
  const startingCash = Number.isFinite(overrides?.startingCash) ? Math.max(0, Math.round(overrides!.startingCash!)) : STARTING_CASH
  const initialDebt = Number.isFinite(overrides?.initialDebt) ? Math.max(0, Math.round(overrides!.initialDebt!)) : 30_000_000
  return createChapterRun('chapter-4', seed, startingCash, { riskBps: 6_000, exposure: 100_000_000, liquidityBuffer: startingCash, missedObligations: 0 }, scenario(seed, 1), OPTIONS, initialDebt)
}

export function chooseChapter4(state: ChapterRunState, decisionId: string): ChapterRunState {
  if (state.chapterId !== 'chapter-4') return state
  return commitChapterDecision(state, decisionId, current => {
    const plans = {
      liquidity: { exposure: 25_000_000, fee: 1_000_000, risk: -1_300, debt: 0 },
      hedge: { exposure: 50_000_000, fee: 4_000_000, risk: -2_500, debt: 0 },
      recovery: { exposure: 100_000_000, fee: 0, risk: 2_000, debt: 15_000_000 },
    } as const
    const plan = plans[decisionId as keyof typeof plans]
    if (!plan) return { revenue: 0, operatingCosts: 0, insight: 'Lựa chọn không hợp lệ.', metrics: current.metrics }
    const marketMove = scaleByBasisPoints(plan.exposure, current.scenario.marketShockBps)
    const operatingRevenue = scaleByBasisPoints(7_000_000, current.scenario.demandBps)
    const operatingCosts = scaleByBasisPoints(8_000_000, current.scenario.costBps) + plan.fee
    return {
      revenue: operatingRevenue + Math.max(0, marketMove),
      operatingCosts: operatingCosts + Math.max(0, -marketMove),
      cashDelta: decisionId === 'recovery' ? 15_000_000 : 0,
      debtDelta: plan.debt,
      metrics: {
        riskBps: Math.max(0, Math.min(10_000, current.metrics.riskBps + plan.risk + Math.max(0, -current.scenario.marketShockBps) / 2)),
        exposure: plan.exposure,
        liquidityBuffer: Math.max(0, current.cash + operatingRevenue - operatingCosts),
        missedObligations: current.metrics.missedObligations + (current.cash + operatingRevenue < operatingCosts ? 1 : 0),
      },
      insight: decisionId === 'recovery'
        ? 'Đòn bẩy khuếch đại cả cơ hội lẫn tổn thất; so sánh khoản vay với dòng tiền chịu sốc.'
        : decisionId === 'hedge'
          ? 'Phòng vệ có chi phí trước mắt nhưng giảm mức lỗ khi cú sốc bất lợi.'
          : 'Thanh khoản giúp trả nghĩa vụ đúng hạn, dù danh mục có thể tăng chậm hơn khi thị trường hồi phục.',
    }
  })
}

export function advanceChapter4(state: ChapterRunState): ChapterRunState {
  if (state.chapterId !== 'chapter-4') return state
  return continueChapterRun(state, round => scenario(state.seed, round), OPTIONS, current =>
    current.cash >= 10_000_000 && current.debt <= DEBT_LIMIT && current.metrics.riskBps <= 8_500 && current.metrics.missedObligations === 0 ? 'won' : 'survived')
}
