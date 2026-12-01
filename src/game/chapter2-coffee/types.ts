export type CoffeeModelId = 'cart' | 'alley' | 'street'
export type CoffeeTileKind = 'start' | 'supply' | 'upgrade' | 'marketing' | 'staff' | 'bank' | 'event' | 'trend' | 'tax'
export type CoffeePhase = 'setup' | 'rolling' | 'encounter' | 'month_report' | 'finished'

export interface CoffeeShopModel {
  id: CoffeeModelId
  name: string
  tagline: string
  setupCost: number
  fixedCost: number
  baseDemandCups: number
  avgTicket: number
  cogsPerCup: number
  startingStockCups: number
  maxCapacityCups: number
}

export interface CoffeeTile {
  id: number
  name: string
  shortName: string
  kind: CoffeeTileKind
  note: string
}

export interface CoffeeSeason {
  month: number
  label: string
  headline: string
  demandMultiplier: number
}

export interface CoffeeEncounterChoice {
  id: string
  label: string
  detail: string
  cost?: number
  gain?: number
}

export interface CoffeeEncounter {
  id: string
  tileId: number
  kind: CoffeeTileKind
  title: string
  description: string
  choices: readonly CoffeeEncounterChoice[]
}

export interface MonthlyPnlReport {
  month: number
  seasonLabel: string
  demandCups: number
  cupsSold: number
  missedCups: number
  revenue: number
  fixedCost: number
  variableCost: number
  loanInterest: number
  savingsInterest: number
  netProfit: number
  cashAfter: number
  ratingAfter: number
  stockAfter: number
  advisorNote: string
}

export interface CoffeeRunState {
  schemaVersion: 1
  chapterId: 'chapter-2'
  seed: string
  rng: number
  month: number
  totalMonths: 6
  turnsInMonth: number
  phase: CoffeePhase
  position: number
  lastDice: number | null
  startingCash: number
  initialDebt: number
  cash: number
  savings: number
  debt: number
  modelId: CoffeeModelId | null
  modelName: string
  baseDemandCups: number
  avgTicket: number
  fixedCost: number
  cogsPerCup: number
  maxCapacityCups: number
  rating: number
  stockCups: number
  marketingBoostPct: number
  upgradeLevel: number
  staffLevel: number
  pendingEncounter: CoffeeEncounter | null
  lastMonthReport: MonthlyPnlReport | null
  reports: MonthlyPnlReport[]
  feed: string[]
  outcome: 'won' | 'failed' | 'bankrupt' | null
  stars: 0 | 1 | 2 | 3
  rankTitle: string
}

export type CoffeeAction =
  | { type: 'select_model'; modelId: CoffeeModelId }
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string }
  | { type: 'buy_supply_pack'; cups: number; cost: number }
  | { type: 'deposit_savings'; amount: number }
  | { type: 'withdraw_savings'; amount: number }
  | { type: 'take_loan'; amount: number }
  | { type: 'repay_loan'; amount: number }
  | { type: 'continue_month' }
