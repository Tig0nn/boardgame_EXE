export type CrisisStanceId = 'cash_fortress' | 'balanced_shield' | 'gold_usd_hedge'

export type CrisisTileKind =
  | 'start'
  | 'gold'
  | 'usd'
  | 'treasury'
  | 'bank'
  | 'illiquid'
  | 'macro_shock'
  | 'obligation'
  | 'stress_test'

export interface CrisisTile {
  id: number
  kind: CrisisTileKind
  name: string
  shortName: string
  note: string
}

export interface CrisisStanceSpec {
  id: CrisisStanceId
  name: string
  tagline: string
  allocationSummary: string
}

export interface CrisisRoundScript {
  round: number
  label: string
  headline: string
  cpiPct: number
  floatingRatePct: number
  usdRateVnd: number
  goldPriceVnd: number
  illiquidDiscountPct: number
  operatingIncomeVnd: number
  operatingCostVnd: number
  clue: string
}

export interface CrisisEncounterFact {
  label: string
  value: string
  tone?: 'neutral' | 'positive' | 'negative'
}

export interface CrisisEncounterChoice {
  id: string
  label: string
  detail: string
  cost?: number
  gain?: number
  impactChips?: string[]
}

export interface CrisisEncounter {
  id: string
  tileId: number
  kind: CrisisTileKind
  title: string
  description: string
  facts?: CrisisEncounterFact[]
  choices: CrisisEncounterChoice[]
}

export interface CrisisLedgerEntry {
  seq: number
  round: number
  tileName: string
  kind: CrisisTileKind | 'round_settlement' | 'setup'
  title: string
  decision: string
  cashBefore: number
  cashAfter: number
  cashDelta: number
  debtAfter: number
  netWorthAfter: number
  note: string
}

export interface CrisisRoundReport {
  round: number
  label: string
  operatingIncome: number
  operatingCosts: number
  termYield: number
  treasuryYield: number
  debtInterestPaid: number
  obligationsPaid: number
  missedObligationThisRound: boolean
  netWorthAfter: number
  debtRatioAfter: number
  advisorSummary: string
}

export interface CrisisCoachBrief {
  severity: 'positive' | 'caution' | 'warning'
  headline: string
  detail: string
  bullets: string[]
}

export interface CrisisRunState {
  schemaVersion: 2
  chapterId: 'chapter-4'
  seed: string
  rollCount: number
  stanceId: CrisisStanceId | null
  stanceName: string
  round: number
  totalRounds: number
  position: number
  lastDice: number | null
  phase: 'setup' | 'rolling' | 'encounter' | 'round_report' | 'finished'
  outcome: 'won' | 'survived' | 'bankrupt' | null
  rankTitle: string
  score: number
  startingNetWorth: number
  cash: number
  termDeposit: number
  treasuryBond: number
  usdReserve: number
  goldChi: number
  illiquidAsset: number
  debt: number
  debtFixedRate: boolean
  pendingObligations: number
  missedObligations: number
  usdRateVnd: number
  goldPriceVnd: number
  floatingRatePct: number
  illiquidDiscountPct: number
  reports: CrisisRoundReport[]
  lastRoundReport: CrisisRoundReport | null
  pendingEncounter: CrisisEncounter | null
  ledger: CrisisLedgerEntry[]
  feed: string[]
  clues: string[]
}

export type CrisisAction =
  | { type: 'select_stance'; stanceId: CrisisStanceId }
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string; amountVnd?: number; units?: number }
  | { type: 'continue_round' }
