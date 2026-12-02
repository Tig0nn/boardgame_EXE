export type CoffeeModelId = 'cart' | 'alley' | 'street'
export type CoffeeTileKind = 'start' | 'supply' | 'upgrade' | 'marketing' | 'staff' | 'bank' | 'event' | 'trend' | 'tax'
export type CoffeePhase = 'setup' | 'rolling' | 'encounter' | 'month_report' | 'finished'

export type IngredientKey =
  | 'phinPowderKg'
  | 'espressoBeansKg'
  | 'freshMilkLiters'
  | 'condensedMilkCans'
  | 'matchaSyrupPacks'
  | 'cupsAndLidsPacks'

export type CoffeeInventory = Record<IngredientKey, number>

export interface IngredientSpec {
  key: IngredientKey
  name: string
  unit: string
  unitPrice: number
  packStep: number
  packLabel: string
  usageNote: string
  perishable: boolean
}

export type DrinkGroupId = 'phin' | 'espresso' | 'trend'
export type PriceTier = 'budget' | 'standard' | 'premium'

export interface DrinkGroupSpec {
  id: DrinkGroupId
  name: string
  subtitle: string
  requiresEspressoMachine?: boolean
  bom: Partial<Record<IngredientKey, number>>
  prices: Record<PriceTier, number>
  demandFactor: Record<PriceTier, number>
}

export interface MenuConfig {
  pricing: Record<DrinkGroupId, PriceTier>
  trendEnabled: boolean
}

export type InvestmentId =
  | 'espresso1Group'
  | 'espresso2Group'
  | 'proGrinder'
  | 'pastryDisplay'
  | 'deliveryApp'
  | 'retailBeans'
  | 'morningKiosk'
  | 'roasteryContract'
  | 'industrialFridge'

export type InvestmentCategory = 'equipment' | 'channel' | 'supply'

export interface CoffeeInvestmentSpec {
  id: InvestmentId
  category: InvestmentCategory
  name: string
  cost: number
  monthlyFixedDelta?: number
  capacityBoost?: number
  depreciable?: boolean
  depositRefundable?: boolean
  summary: string
  effectChips: string[]
}

export interface OwnedEquipmentRecord {
  id: InvestmentId
  cost: number
  acquiredReportsCount: number
}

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
  startingInventory: CoffeeInventory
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

export interface EncounterFact {
  label: string
  value: string
  tone?: 'neutral' | 'positive' | 'negative'
}

export interface CoffeeEncounterChoice {
  id: string
  label: string
  detail: string
  cost?: number
  gain?: number
  obligation?: number
  impactChips?: string[]
}

export interface CoffeeEncounter {
  id: string
  tileId: number
  kind: CoffeeTileKind
  title: string
  description: string
  facts?: EncounterFact[]
  choices: readonly CoffeeEncounterChoice[]
}

export interface CoffeeLedgerEntry {
  seq: number
  month: number
  tileName: string
  kind: 'setup' | 'encounter' | 'shop' | 'investment' | 'bank' | 'month_close'
  title: string
  decision: string
  cashBefore: number
  cashAfter: number
  cashDelta: number
  debtAfter: number
  netCashAfter: number
  obligationAfter: number
  note: string
}

export interface DrinkGroupReportLine {
  demand: number
  sold: number
  missed: number
  revenue: number
  cogs: number
}

export interface MonthlyPnlReport {
  month: number
  seasonLabel: string
  demandCups: number
  cupsSold: number
  missedCups: number
  drinkBreakdown: Record<DrinkGroupId, DrinkGroupReportLine>
  sideRevenue: number
  sideCogs: number
  revenue: number
  fixedCost: number
  variableCost: number
  appCommission: number
  milkSpoiledLiters: number
  milkSpoilageLoss: number
  loanInterest: number
  savingsInterest: number
  investmentIncome: number
  obligationsPaid: number
  netProfit: number
  cashAfter: number
  netWorthAfter: number
  ratingAfter: number
  stockAfter: number
  advisorNote: string
}

export interface CoffeeRunState {
  schemaVersion: 2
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
  bondFund: number
  roasteryEquity: number
  debt: number
  pendingObligations: number
  modelId: CoffeeModelId | null
  modelName: string
  baseDemandCups: number
  avgTicket: number
  fixedCost: number
  cogsPerCup: number
  maxCapacityCups: number
  rating: number
  stockCups: number
  inventory: CoffeeInventory
  menu: MenuConfig
  investments: Record<InvestmentId, boolean>
  deliveryAppActive: boolean
  equipmentLedger: OwnedEquipmentRecord[]
  marketingBoostPct: number
  upgradeLevel: number
  staffLevel: number
  pendingEncounter: CoffeeEncounter | null
  lastMonthReport: MonthlyPnlReport | null
  reports: MonthlyPnlReport[]
  feed: string[]
  ledger: CoffeeLedgerEntry[]
  outcome: 'won' | 'failed' | 'bankrupt' | null
  stars: 0 | 1 | 2 | 3
  rankTitle: string
}

export type CoffeeAction =
  | { type: 'select_model'; modelId: CoffeeModelId; priceTier?: PriceTier }
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string; amountVnd?: number }
  | { type: 'buy_ingredient'; key: IngredientKey; quantity: number }
  | { type: 'restock_smart' }
  | { type: 'set_price_tier'; group: DrinkGroupId; tier: PriceTier }
  | { type: 'toggle_trend_menu' }
  | { type: 'buy_investment'; id: InvestmentId }
  | { type: 'toggle_delivery_app' }
  | { type: 'deposit_bond_fund'; amount: number }
  | { type: 'withdraw_bond_fund'; amount: number }
  | { type: 'invest_roastery_equity' }
  | { type: 'exit_roastery_equity' }
  | { type: 'buy_supply_pack'; cups: number; cost: number }
  | { type: 'deposit_savings'; amount: number }
  | { type: 'withdraw_savings'; amount: number }
  | { type: 'take_loan'; amount: number }
  | { type: 'repay_loan'; amount: number }
  | { type: 'continue_month' }
