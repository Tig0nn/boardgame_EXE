import type { ChapterId } from '../data/chapters.ts'
import { hashSeed, random } from './random.ts'

export type ChapterRunPhase = 'decision' | 'report' | 'finished'
export type ChapterOutcome = 'won' | 'survived' | 'insolvent'

export interface ChapterDecisionOption {
  id: string
  title: string
  detail: string
}

export interface ChapterScenario {
  id: string
  title: string
  description: string
  demandBps: number
  costBps: number
  marketShockBps: number
}

export interface ChapterLedger {
  revenue: number
  operatingCosts: number
  operatingProfit: number
  cashDelta: number
  debtDelta: number
  insight: string
}

export interface ChapterRoundRecord extends ChapterLedger {
  round: number
  scenarioTitle: string
  decisionId: string
  decisionTitle: string
  cashBefore: number
  cashAfter: number
  debtBefore: number
  debtAfter: number
  metricsAfter: Record<string, number>
}

export interface ChapterRunState {
  schemaVersion: 1
  chapterId: Extract<ChapterId, 'chapter-2' | 'chapter-3' | 'chapter-4' | 'chapter-5'>
  seed: string
  phase: ChapterRunPhase
  round: number
  totalRounds: 4
  startingCash: number
  cash: number
  debt: number
  metrics: Record<string, number>
  scenario: ChapterScenario
  options: ChapterDecisionOption[]
  history: ChapterRoundRecord[]
  outcome: ChapterOutcome | null
}

export interface ChapterResolution {
  revenue: number
  operatingCosts: number
  cashDelta?: number
  debtDelta?: number
  metrics: Record<string, number>
  insight: string
}

export function seededValue(seed: string, namespace: string): number {
  return random(hashSeed(`${seed}:${namespace}`))[0]
}

export function seededInteger(seed: string, namespace: string, min: number, max: number): number {
  return min + Math.floor(seededValue(seed, namespace) * (max - min + 1))
}

export function scaleByBasisPoints(value: number, basisPoints: number): number {
  return Math.round(value * basisPoints / 10_000)
}

export function makeScenario(
  chapterId: ChapterRunState['chapterId'],
  seed: string,
  round: number,
  template: { title: string; description: string },
  ranges: { demand: [number, number]; cost: [number, number]; shock: [number, number] },
): ChapterScenario {
  return {
    id: `${chapterId}-round-${round}`,
    title: template.title,
    description: template.description,
    demandBps: seededInteger(seed, `${chapterId}:${round}:demand`, ...ranges.demand),
    costBps: seededInteger(seed, `${chapterId}:${round}:cost`, ...ranges.cost),
    marketShockBps: seededInteger(seed, `${chapterId}:${round}:shock`, ...ranges.shock),
  }
}

export function createChapterRun(
  chapterId: ChapterRunState['chapterId'],
  seed: string,
  startingCash: number,
  initialMetrics: Record<string, number>,
  scenario: ChapterScenario,
  options: ChapterDecisionOption[],
  initialDebt = 0,
): ChapterRunState {
  return {
    schemaVersion: 1,
    chapterId,
    seed: seed.trim() || `${chapterId}-challenge-default`,
    phase: 'decision',
    round: 1,
    totalRounds: 4,
    startingCash,
    cash: startingCash,
    debt: initialDebt,
    metrics: { ...initialMetrics },
    scenario,
    options: options.map(option => ({ ...option })),
    history: [],
    outcome: null,
  }
}

export function commitChapterDecision(
  state: ChapterRunState,
  decisionId: string,
  resolve: (state: ChapterRunState) => ChapterResolution,
): ChapterRunState {
  if (state.phase !== 'decision' || !state.options.some(option => option.id === decisionId)) return state
  const option = state.options.find(candidate => candidate.id === decisionId)!
  const resolution = resolve(state)
  const revenue = Math.max(0, Math.round(resolution.revenue))
  const operatingCosts = Math.max(0, Math.round(resolution.operatingCosts))
  const cashDelta = Math.round(resolution.cashDelta ?? 0)
  const debtBefore = state.debt
  const requestedDebt = Math.max(0, debtBefore + Math.round(resolution.debtDelta ?? 0))
  const cashBefore = state.cash
  const rawCashAfter = cashBefore + revenue - operatingCosts + cashDelta
  const shortfall = Math.max(0, -rawCashAfter)
  const cashAfter = Math.max(0, rawCashAfter)
  const debtAfter = requestedDebt + shortfall
  const insolvent = debtAfter > Math.max(state.startingCash * 1.5, 100_000_000) && cashAfter === 0
  const metrics = Object.fromEntries(Object.entries({ ...state.metrics, ...resolution.metrics }).map(([key, value]) => [key, Math.round(value)]))
  const record: ChapterRoundRecord = {
    round: state.round,
    scenarioTitle: state.scenario.title,
    decisionId,
    decisionTitle: option.title,
    revenue,
    operatingCosts,
    operatingProfit: revenue - operatingCosts,
    cashDelta,
    debtDelta: debtAfter - debtBefore,
    insight: resolution.insight,
    cashBefore,
    cashAfter,
    debtBefore,
    debtAfter,
    metricsAfter: metrics,
  }
  return {
    ...state,
    phase: insolvent ? 'finished' : 'report',
    cash: cashAfter,
    debt: debtAfter,
    metrics,
    history: [...state.history, record],
    options: [],
    outcome: insolvent ? 'insolvent' : null,
  }
}

export function continueChapterRun(
  state: ChapterRunState,
  nextScenario: (round: number) => ChapterScenario,
  options: readonly ChapterDecisionOption[],
  evaluate: (state: ChapterRunState) => Exclude<ChapterOutcome, 'insolvent'>,
): ChapterRunState {
  if (state.phase !== 'report') return state
  if (state.round >= state.totalRounds) return { ...state, phase: 'finished', outcome: evaluate(state) }
  const nextRound = state.round + 1
  return { ...state, round: nextRound, phase: 'decision', scenario: nextScenario(nextRound), options: options.map(option => ({ ...option })) }
}

export function cumulativeProfit(state: ChapterRunState): number {
  return state.history.reduce((total, record) => total + record.operatingProfit, 0)
}

export const DEFAULT_CHALLENGE_SEEDS = {
  'chapter-2': 'startup-steady-2026',
  'chapter-3': 'market-capacity-2026',
  'chapter-4': 'liquidity-shock-2026',
  'chapter-5': 'patient-growth-2026',
} as const
