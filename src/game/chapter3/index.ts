import type { ChapterRunState, ChapterScenario } from '../chapter-runtime.ts'
import { commitChapterDecision, continueChapterRun, createChapterRun, cumulativeProfit, makeScenario, scaleByBasisPoints } from '../chapter-runtime.ts'

const STARTING_CASH = 160_000_000
const SCENARIOS = [
  ['Nhu cầu phân hóa', 'Khách hàng dịch chuyển giữa các nhóm sản phẩm trong kỳ.'],
  ['Nguồn cung gián đoạn', 'Chi phí nhập hàng biến động; tồn kho quyết định khả năng giao hàng.'],
  ['Áp lực công suất', 'Đơn hàng tăng nhưng đội ngũ và quy trình có giới hạn.'],
  ['Cơ hội mở rộng', 'Tăng quy mô có thể mở thêm doanh thu nhưng làm dòng tiền căng hơn.'],
] as const
const OPTIONS = [
  { id: 'reliable', title: 'Ưu tiên độ tin cậy', detail: 'Giữ lượng tồn vừa đủ và bảo vệ chất lượng dịch vụ.' },
  { id: 'stock-up', title: 'Tăng dự trữ', detail: 'Mua trước để chống thiếu hàng; vốn lưu động bị giữ trong kho.' },
  { id: 'expand', title: 'Mở rộng công suất', detail: 'Tăng doanh thu tiềm năng với chi phí vận hành và rủi ro cao hơn.' },
]

function scenario(seed: string, round: number): ChapterScenario {
  const [title, description] = SCENARIOS[round - 1]
  return makeScenario('chapter-3', seed, round, { title, description }, { demand: [8_000, 12_000], cost: [9_000, 11_800], shock: [0, 0] })
}

export function createChapter3Run(seed = 'market-capacity-2026', overrides?: { startingCash?: number; initialDebt?: number }): ChapterRunState {
  const startingCash = Number.isFinite(overrides?.startingCash) ? Math.max(0, Math.round(overrides!.startingCash!)) : STARTING_CASH
  const initialDebt = Number.isFinite(overrides?.initialDebt) ? Math.max(0, Math.round(overrides!.initialDebt!)) : 0
  return createChapterRun('chapter-3', seed, startingCash, { serviceLevelBps: 9_000, inventoryIndex: 50, capacityIndex: 50, growthIndex: 0 }, scenario(seed, 1), OPTIONS, initialDebt)
}

export function chooseChapter3(state: ChapterRunState, decisionId: string): ChapterRunState {
  if (state.chapterId !== 'chapter-3') return state
  return commitChapterDecision(state, decisionId, current => {
    const plans = {
      reliable: { revenue: 59_000_000, costs: 39_000_000, service: 1_000, inventory: 0, capacity: 0, growth: 4 },
      'stock-up': { revenue: 72_000_000, costs: 52_000_000, service: 1_400, inventory: 12, capacity: 0, growth: 7 },
      expand: { revenue: 88_000_000, costs: 69_000_000, service: -400, inventory: -5, capacity: 16, growth: 13 },
    } as const
    const plan = plans[decisionId as keyof typeof plans]
    if (!plan) return { revenue: 0, operatingCosts: 0, insight: 'Lựa chọn không hợp lệ.', metrics: current.metrics }
    const revenue = scaleByBasisPoints(plan.revenue, current.scenario.demandBps)
    const costs = scaleByBasisPoints(plan.costs, current.scenario.costBps)
    return {
      revenue,
      operatingCosts: costs,
      metrics: {
        serviceLevelBps: Math.max(0, Math.min(10_000, current.metrics.serviceLevelBps + plan.service)),
        inventoryIndex: Math.max(0, Math.min(100, current.metrics.inventoryIndex + plan.inventory)),
        capacityIndex: Math.max(0, Math.min(100, current.metrics.capacityIndex + plan.capacity)),
        growthIndex: current.metrics.growthIndex + plan.growth,
      },
      insight: decisionId === 'expand'
        ? 'Công suất tăng tạo dư địa doanh thu; kiểm tra xem nhu cầu và dòng tiền có theo kịp không.'
        : decisionId === 'stock-up'
          ? 'Tồn kho giúp giảm nguy cơ thiếu hàng nhưng làm vốn lưu động kém linh hoạt.'
          : 'Độ tin cậy hỗ trợ giữ khách; tăng trưởng có thể chậm hơn khi công suất chưa mở rộng.',
    }
  })
}

export function advanceChapter3(state: ChapterRunState): ChapterRunState {
  if (state.chapterId !== 'chapter-3') return state
  return continueChapterRun(state, round => scenario(state.seed, round), OPTIONS, current =>
    cumulativeProfit(current) >= 0 && current.cash >= current.startingCash * 0.75 && current.metrics.serviceLevelBps >= 5_000 ? 'won' : 'survived')
}
