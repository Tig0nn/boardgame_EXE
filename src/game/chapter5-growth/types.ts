export type GrowthFocusId = 'organic_chain' | 'franchise_fast' | 'angel_scale'

export type GrowthTileKind =
  | 'start'
  | 'store_expand'
  | 'central_kitchen'
  | 'franchise_deal'
  | 'angel_pitch'
  | 'bank'
  | 'qa_audit'
  | 'supply_event'
  | 'brand_boost'

export interface GrowthTile {
  id: number
  kind: GrowthTileKind
  name: string
  shortName: string
  note: string
}

export interface GrowthFocusSpec {
  id: GrowthFocusId
  name: string
  tagline: string
  allocationSummary: string
}

export interface GrowthRoundScript {
  round: number
  label: string
  headline: string
  demandFactor: number
  supplyCostInflPct: number
  maxAngelRoundVnd: number
  angelPreMoneyFloorVnd: number
  clue: string
}

export interface GrowthEncounterFact {
  label: string
  value: string
  tone?: 'neutral' | 'positive' | 'negative'
}

export interface GrowthEncounterChoice {
  id: string
  label: string
  detail: string
  cost?: number
  gain?: number
  impactChips?: string[]
}

export interface GrowthEncounter {
  id: string
  tileId: number
  kind: GrowthTileKind
  title: string
  description: string
  facts?: GrowthEncounterFact[]
  choices: GrowthEncounterChoice[]
}

export interface GrowthLedgerEntry {
  seq: number
  round: number
  tileName: string
  kind: GrowthTileKind | 'round_settlement' | 'setup'
  title: string
  decision: string
  cashBefore: number
  cashAfter: number
  cashDelta: number
  debtAfter: number
  valuationAfter: number
  note: string
}

export interface GrowthRoundReport {
  round: number
  label: string
  chainRevenue: number
  chainCogs: number
  cogsRatioPct: number
  fixedOpex: number
  franchiseIncome: number
  debtInterestPaid: number
  quarterlyEbitda: number
  valuationAfter: number
  founderOwnershipPct: number
  advisorSummary: string
}

export interface GrowthCoachBrief {
  severity: 'positive' | 'caution' | 'warning'
  headline: string
  detail: string
  bullets: string[]
}

export interface GrowthRunState {
  schemaVersion: 2
  chapterId: 'chapter-5'
  seed: string
  rollCount: number
  focusId: GrowthFocusId | null
  focusName: string
  round: number
  totalRounds: number
  position: number
  lastDice: number | null
  phase: 'setup' | 'rolling' | 'encounter' | 'round_report' | 'finished'
  outcome: 'won' | 'survived' | 'bankrupt' | null
  rankTitle: string
  score: number
  cash: number
  debt: number
  ownedStores: number
  franchiseStores: number
  centralKitchen: boolean
  brandScore: number
  founderOwnershipPct: number
  capitalRaisedVnd: number
  angelRoundsDone: number
  pendingObligations: number
  demandFactor: number
  supplyCostInflPct: number
  reports: GrowthRoundReport[]
  lastRoundReport: GrowthRoundReport | null
  pendingEncounter: GrowthEncounter | null
  ledger: GrowthLedgerEntry[]
  feed: string[]
  clues: string[]
}

export type GrowthAction =
  | { type: 'select_focus'; focusId: GrowthFocusId }
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string; amountVnd?: number }
  | { type: 'continue_round' }
