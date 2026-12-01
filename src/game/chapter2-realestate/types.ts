export type ZoneId = 'old_market' | 'new_residential' | 'commercial' | 'industrial'
export type PropertyClass = 'land' | 'townhouse' | 'apartment' | 'retail' | 'industrial'
export type LegalGrade = 'pink_book' | 'red_book' | 'shared_book' | 'handwritten' | 'planning_hold'
export type SystemCreditState = 'over_wide' | 'wide' | 'normal' | 'tight' | 'very_tight' | 'frozen'
export type CreditGrade = 'A' | 'B' | 'C' | 'D' | 'E'
export type TileKind = 'start' | 'property' | 'news' | 'opportunity' | 'risk' | 'tax_property' | 'tax_income' | 'bank' | 'exchange' | 'planning'
export type RealEstatePhase =
  | 'intro_npc'
  | 'playing'
  | 'event'
  | 'sunrise_miniboss'
  | 'boss_wave'
  | 'round_report'
  | 'finished'

export interface BoardTile {
  id: number
  name: string
  shortName: string
  zone: ZoneId
  kind: TileKind
  propertyClass?: PropertyClass
  basePrice?: number
  rentYieldBps?: number
  maintenanceBps?: number
  legal?: LegalGrade
  betaUp?: number
  betaDown?: number
  liquidityRounds?: number
  note: string
}

export interface OwnedProperty {
  uid: string
  tileId: number
  name: string
  zone: ZoneId
  propertyClass: PropertyClass
  purchasePrice: number
  purchaseRound: number
  currentPrice: number
  rentYieldBps: number
  maintenanceBps: number
  legal: LegalGrade
  legalInspected: boolean
  legalVerifiedSafe: boolean
  betaUp: number
  betaDown: number
  liquidityRounds: number
  frozenUntilRound: number
  isSunrise?: boolean
  isForeclosure?: boolean
  renovationLevel?: 0 | 1 | 2
  lastRenovatedRound?: number
  leaseMode?: 'short_term' | 'long_term'
  leaseLockedUntilRound?: number
}

export interface Loan {
  id: string
  type: 'mortgage' | 'unsecured' | 'promo' | 'black' | 'developer' | 'carryover'
  label: string
  propertyUid?: string
  principalOriginal: number
  balance: number
  baseRateAtOriginationBps: number
  marginBps: number
  fixedRateBps?: number
  floating: boolean
  graceRoundsLeft: number
  dueRound?: number
}

export interface PendingSale {
  propertyUid: string
  name: string
  grossValue: number
  netProceeds: number
  settlesAtRound: number
}

export interface MacroState {
  round: number
  phaseLabel: string
  headline: string
  baseRateBps: number
  hpi: number
  prevHpi: number
  fomo: number
  systemCredit: SystemCreditState
  marketLiquidityPct: number
}

export interface RealEstateEventCard {
  id: string
  category: 'news' | 'opportunity' | 'risk' | 'planning'
  title: string
  description: string
  roundWindow: [number, number]
}

export interface NpcDialogChoice {
  id: string
  label: string
  detail: string
}

export interface NpcDialogEvent {
  sceneId: string
  speaker: string
  title: string
  dialogue: string
  choices: readonly NpcDialogChoice[]
}

export interface ForeclosureLot {
  id: string
  name: string
  zone: ZoneId
  propertyClass: PropertyClass
  marketValue: number
  auctionPrice: number
  rentYieldBps: number
}

export interface BossWaveState {
  wave: 1 | 2 | 3 | 4
  title: string
  description: string
  foreclosureLots?: readonly ForeclosureLot[]
}

export interface RoundCashflowReport {
  round: number
  hpi: number
  rentIncome: number
  salesProceeds: number
  savingsInterest: number
  interestPaid: number
  principalPaid: number
  maintenanceAndTax: number
  netCashflow: number
  netWorthBefore: number
  netWorthAfter: number
  creditScoreAfter: number
  advisorNote: string
}

export interface RealEstateSecondaryGoal {
  id: string
  label: string
  achieved: boolean
}

export interface RealEstateRunState {
  schemaVersion: 2
  chapterId: 'chapter-2'
  seed: string
  rng: number
  round: number
  totalRounds: 8
  phase: RealEstatePhase
  position: number
  lastDice: [number, number] | null
  startingCash: number
  initialDebt: number
  cash: number
  savings: number
  creditScore: number
  reputation: number
  ethics: number
  trust: { lan: number; tuan: number; sau: number; hung: number }
  actionsLeft: number
  maxActions: number
  rolledThisRound: boolean
  tilePrices: Record<number, number>
  zoneShockBps: Record<ZoneId, number>
  properties: OwnedProperty[]
  loans: Loan[]
  pendingSales: PendingSale[]
  macro: MacroState
  hpiHistory: number[]
  marginCall: { propertyUid: string; deadlineRound: number } | null
  promoClaimed: boolean
  latePayments: number
  marginCallCount: number
  blackLoanDefaulted: boolean
  sunriseBoughtCount: number
  sunriseInspected: boolean
  rejectedFomoCount: number
  legalInspectionsCount: number
  bottomBoughtCount: number
  pendingNpc: NpcDialogEvent | null
  pendingEvent: RealEstateEventCard | null
  bossWave: BossWaveState | null
  lastRoundReport: RoundCashflowReport | null
  reports: RoundCashflowReport[]
  feed: string[]
  outcome: 'won' | 'failed' | 'bankrupt' | null
  score: number
  stars: 0 | 1 | 2 | 3
  rankTitle: string
  secondaryGoals: RealEstateSecondaryGoal[]
}

export type RealEstateAction =
  | { type: 'roll_dice' }
  | { type: 'buy_property'; tileId: number; loanPercent: number }
  | { type: 'sell_property'; propertyUid: string; fireSale: boolean; fireDiscountPct?: 15 | 20 | 30 }
  | { type: 'take_promo_loan' }
  | { type: 'take_unsecured_loan'; amount: number }
  | { type: 'take_black_loan'; amount: number }
  | { type: 'repay_loan'; loanId: string; amount: number }
  | { type: 'deposit_savings'; amount: number }
  | { type: 'withdraw_savings'; amount: number }
  | { type: 'inspect_legal'; propertyUid: string }
  | { type: 'renovate_property'; propertyUid: string }
  | { type: 'set_lease_mode'; propertyUid: string; leaseMode: 'short_term' | 'long_term' }
  | { type: 'resolve_npc'; choiceId: string }
  | { type: 'resolve_event' }
  | { type: 'resolve_sunrise'; choiceId: 'skip' | 'buy_1' | 'buy_2' | 'inspect_then_buy' }
  | { type: 'resolve_boss_wave'; choiceId: string; lotId?: string }
  | { type: 'end_round' }
  | { type: 'next_round' }
