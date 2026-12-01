import type { ChapterRunState, ChapterScenario } from '../chapter-runtime.ts'
import { commitChapterDecision, continueChapterRun, createChapterRun, cumulativeProfit, makeScenario, scaleByBasisPoints } from '../chapter-runtime.ts'

const STARTING_CASH = 90_000_000
const SCENARIOS = [
  ['Thử nhu cầu', 'Khách hàng phản hồi với mức giá và cách giới thiệu sản phẩm.'],
  ['Chi phí đầu vào đổi nhịp', 'Giá nguyên liệu và sức mua biến động theo diễn biến thị trường trong kỳ.'],
  ['Đối thủ cạnh tranh', 'Lựa chọn giá bán ảnh hưởng đồng thời đến lượng khách và biên lãi.'],
  ['Kỳ chốt hòa vốn', 'Đánh giá mô hình có đủ dòng tiền để tiếp tục vận hành.'],
] as const
const OPTIONS = [
  { id: 'lean', title: 'Giá phổ thông', detail: 'Giá 30.000 VND · biên đóng góp 18.000 VND/đơn vị · định phí 12.000.000 VND/kỳ.' },
  { id: 'value', title: 'Định vị cao cấp', detail: 'Giá 48.000 VND · biên đóng góp 28.000 VND/đơn vị · định phí 16.000.000 VND/kỳ.' },
  { id: 'expand', title: 'Mở rộng sản lượng', detail: 'Giá 28.000 VND · biên đóng góp 16.000 VND/đơn vị · định phí 30.000.000 VND/kỳ.' },
]

function scenario(seed: string, round: number): ChapterScenario {
  const [title, description] = SCENARIOS[round - 1]
  return makeScenario('chapter-2', seed, round, { title, description }, { demand: [9_000, 11_000], cost: [9_500, 11_200], shock: [0, 0] })
}

export function createChapter2Run(seed = 'startup-steady-2026', overrides?: { startingCash?: number; initialDebt?: number }): ChapterRunState {
  const startingCash = Number.isFinite(overrides?.startingCash) ? Math.max(0, Math.round(overrides!.startingCash!)) : STARTING_CASH
  const initialDebt = Number.isFinite(overrides?.initialDebt) ? Math.max(0, Math.round(overrides!.initialDebt!)) : 0
  return createChapterRun('chapter-2', seed, startingCash, {
    breakEvenPeriods: 0,
    runwayPeriods: 12,
    modelScore: 0,
    unitsSold: 0,
    breakEvenUnits: 0,
    pricePerUnit: 0,
    fixedCosts: 0,
    variableCostPerUnit: 0,
    grossMarginBps: 0,
  }, scenario(seed, 1), OPTIONS, initialDebt)
}

export function chooseChapter2(state: ChapterRunState, decisionId: string): ChapterRunState {
  if (state.chapterId !== 'chapter-2') return state
  return commitChapterDecision(state, decisionId, current => {
    const { demandBps, costBps } = current.scenario
    const plans = {
      lean: { price: 30_000, variableCost: 12_000, fixedCost: 12_000_000, expectedUnits: 1_400 },
      value: { price: 48_000, variableCost: 20_000, fixedCost: 16_000_000, expectedUnits: 1_000 },
      expand: { price: 28_000, variableCost: 12_000, fixedCost: 30_000_000, expectedUnits: 2_000 },
    } as const
    const plan = plans[decisionId as keyof typeof plans]
    if (!plan) return { revenue: 0, operatingCosts: 0, insight: 'Lựa chọn không hợp lệ.', metrics: current.metrics }
    const unitsSold = Math.max(0, Math.round(scaleByBasisPoints(plan.expectedUnits, demandBps)))
    const revenue = unitsSold * plan.price
    const variableCosts = unitsSold * scaleByBasisPoints(plan.variableCost, costBps)
    const costs = plan.fixedCost + variableCosts
    const profit = revenue - costs
    const breakEvenUnits = Math.ceil(plan.fixedCost / (plan.price - plan.variableCost))
    const cashAfterPeriod = Math.max(0, current.cash + profit)
    const breakEvenPeriods = current.metrics.breakEvenPeriods + (profit >= 0 ? 1 : 0)
    return {
      revenue,
      operatingCosts: costs,
      metrics: {
        breakEvenPeriods,
        runwayPeriods: profit >= 0 ? 12 : Math.min(12, Math.floor(cashAfterPeriod / Math.abs(profit))),
        modelScore: current.metrics.modelScore + (profit >= 0 ? 1 : 0),
        unitsSold,
        breakEvenUnits,
        pricePerUnit: plan.price,
        fixedCosts: plan.fixedCost,
        variableCostPerUnit: scaleByBasisPoints(plan.variableCost, costBps),
        grossMarginBps: revenue > 0 ? Math.round((revenue - variableCosts) * 10_000 / revenue) : 0,
      },
      insight: profit >= 0
        ? `Đã bán ${unitsSold.toLocaleString('vi-VN')} đơn vị; điểm hòa vốn của phương án là ${breakEvenUnits.toLocaleString('vi-VN')} đơn vị/kỳ. Kỳ này có lãi, nhưng hãy theo dõi sức mua và chi phí đầu vào.`
        : `Kỳ này lỗ ${Math.abs(profit).toLocaleString('vi-VN')} VND. So sánh sản lượng ${unitsSold.toLocaleString('vi-VN')} với điểm hòa vốn ${breakEvenUnits.toLocaleString('vi-VN')} đơn vị trước khi tăng định phí.`,
    }
  })
}

export function advanceChapter2(state: ChapterRunState): ChapterRunState {
  if (state.chapterId !== 'chapter-2') return state
  return continueChapterRun(state, round => scenario(state.seed, round), OPTIONS, current =>
    cumulativeProfit(current) >= 0 && current.metrics.breakEvenPeriods >= 2 && current.cash >= current.startingCash * 0.5 ? 'won' : 'survived')
}
