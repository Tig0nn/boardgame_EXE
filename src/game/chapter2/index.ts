import type { ChapterRunState, ChapterScenario } from '../chapter-runtime.ts'
import { commitChapterDecision, continueChapterRun, createChapterRun, cumulativeProfit, makeScenario, scaleByBasisPoints } from '../chapter-runtime.ts'

const STARTING_CASH = 90_000_000
const SCENARIOS = [
  ['Thử nhu cầu', 'Khách hàng phản hồi với mức giá và cách giới thiệu sản phẩm.'],
  ['Chi phí đầu vào đổi nhịp', 'Giá nguyên liệu và sức mua thay đổi theo kịch bản của seed.'],
  ['Đối thủ cạnh tranh', 'Lựa chọn giá bán ảnh hưởng đồng thời đến lượng khách và biên lãi.'],
  ['Kỳ chốt hòa vốn', 'Đánh giá mô hình có đủ dòng tiền để tiếp tục vận hành.'],
] as const
const OPTIONS = [
  { id: 'lean', title: 'Vận hành tinh gọn', detail: 'Giữ chi phí thấp, doanh thu vừa phải và runway ổn định.' },
  { id: 'value', title: 'Tạo khác biệt', detail: 'Đầu tư chất lượng để tăng doanh thu, đổi lại định phí cao hơn.' },
  { id: 'expand', title: 'Đẩy mạnh tăng trưởng', detail: 'Tăng công suất và tiếp thị; lợi nhuận phụ thuộc sức mua.' },
]

function scenario(seed: string, round: number): ChapterScenario {
  const [title, description] = SCENARIOS[round - 1]
  return makeScenario('chapter-2', seed, round, { title, description }, { demand: [9_000, 11_000], cost: [9_500, 11_200], shock: [0, 0] })
}

export function createChapter2Run(seed = 'startup-steady-2026'): ChapterRunState {
  return createChapterRun('chapter-2', seed, STARTING_CASH, { breakEvenPeriods: 0, runwayPeriods: 4, modelScore: 0 }, scenario(seed, 1), OPTIONS)
}

export function chooseChapter2(state: ChapterRunState, decisionId: string): ChapterRunState {
  if (state.chapterId !== 'chapter-2') return state
  return commitChapterDecision(state, decisionId, current => {
    const { demandBps, costBps } = current.scenario
    const plans = {
      lean: { revenue: 36_000_000, fixed: 14_000_000, variableBps: 5_300 },
      value: { revenue: 45_000_000, fixed: 19_000_000, variableBps: 5_500 },
      expand: { revenue: 58_000_000, fixed: 27_000_000, variableBps: 6_000 },
    } as const
    const plan = plans[decisionId as keyof typeof plans]
    if (!plan) return { revenue: 0, operatingCosts: 0, insight: 'Lựa chọn không hợp lệ.', metrics: current.metrics }
    const revenue = scaleByBasisPoints(plan.revenue, demandBps)
    const costs = plan.fixed + scaleByBasisPoints(scaleByBasisPoints(plan.revenue, plan.variableBps), costBps)
    const profit = revenue - costs
    const breakEvenPeriods = current.metrics.breakEvenPeriods + (profit >= 0 ? 1 : 0)
    return {
      revenue,
      operatingCosts: costs,
      metrics: { breakEvenPeriods, runwayPeriods: revenue >= costs ? 4 : Math.max(0, current.metrics.runwayPeriods - 1), modelScore: current.metrics.modelScore + (profit >= 0 ? 1 : 0) },
      insight: profit >= 0 ? 'Kỳ này đạt hòa vốn vận hành; hãy tiếp tục theo dõi runway và chất lượng doanh thu.' : 'Kỳ này lỗ vận hành; so sánh biên đóng góp với định phí trước khi mở rộng.',
    }
  })
}

export function advanceChapter2(state: ChapterRunState): ChapterRunState {
  if (state.chapterId !== 'chapter-2') return state
  return continueChapterRun(state, round => scenario(state.seed, round), OPTIONS, current =>
    cumulativeProfit(current) >= 0 && current.metrics.breakEvenPeriods >= 2 && current.cash >= STARTING_CASH * 0.5 ? 'won' : 'survived')
}
