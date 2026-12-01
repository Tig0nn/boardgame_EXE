export type StockTicker = 'VNB' | 'FOODMART' | 'POWERGRID' | 'TECHNOVA' | 'LANDCO' | 'BYTEVN' | 'SOLARX' | 'GOLD'
export type StockSector = 'bank' | 'consumer' | 'energy' | 'tech' | 'realestate' | 'safe'
export type StockTileKind = 'start' | 'stock' | 'news' | 'report' | 'bank' | 'gold' | 'ipo' | 'exchange' | 'event'
export type StocksPhase = 'rolling' | 'encounter' | 'round_report' | 'finished'

export interface StockAssetDef {
  ticker: StockTicker
  name: string
  sector: StockSector
  sectorLabel: string
  initialPrice: number
  dividendBps: number
  valuationLabel: 'Rẻ' | 'Hợp lý' | 'Đắt'
  note: string
  isIpo?: boolean
  isSafeHaven?: boolean
}

export interface StockTile {
  id: number
  name: string
  shortName: string
  kind: StockTileKind
  ticker?: StockTicker
  note: string
}

export interface StockHolding {
  ticker: StockTicker
  shares: number
  avgCost: number
  stopLossActive: boolean
  takeProfitActive: boolean
}

export interface StockRoundScript {
  round: number
  label: string
  headline: string
  vnxIndex: number
  fearGreed: number
  returnsPct: Record<StockTicker, number>
}

export interface StockEncounterFact {
  label: string
  value: string
  tone?: 'neutral' | 'positive' | 'negative'
}

export interface StockEncounterChoice {
  id: string
  label: string
  detail: string
  cost?: number
  gain?: number
  obligation?: number
  impactChips?: string[]
}

export interface StockEncounter {
  id: string
  tileId: number
  kind: StockTileKind
  ticker?: StockTicker
  title: string
  description: string
  facts?: StockEncounterFact[]
  choices: readonly StockEncounterChoice[]
}

export interface StocksLedgerEntry {
  seq: number
  round: number
  tileName: string
  kind: 'encounter' | 'trade' | 'order' | 'bank' | 'round_close'
  title: string
  decision: string
  cashBefore: number
  cashAfter: number
  cashDelta: number
  debtAfter: number
  netWorthAfter: number
  obligationAfter: number
  note: string
}

export interface RoundMarketReport {
  round: number
  phaseLabel: string
  vnxIndex: number
  fearGreed: number
  dividendIncome: number
  savingsInterest: number
  obligationsPaid: number
  triggeredOrders: string[]
  netWorthAfter: number
  holdingsCount: number
  advisorNote: string
}

export interface StocksRunState {
  schemaVersion: 1
  chapterId: 'chapter-3'
  seed: string
  rng: number
  round: number
  totalRounds: 6
  turnsInRound: number
  phase: StocksPhase
  position: number
  lastDice: number | null
  startingCash: number
  initialDebt: number
  cash: number
  savings: number
  debt: number
  pendingObligations: number
  vnxIndex: number
  fearGreed: number
  vnxHistory: number[]
  prices: Record<StockTicker, number>
  prevPrices: Record<StockTicker, number>
  holdings: StockHolding[]
  ipoAvailable: boolean
  ipoSubscribed: boolean
  clues: string[]
  pendingEncounter: StockEncounter | null
  lastRoundReport: RoundMarketReport | null
  reports: RoundMarketReport[]
  feed: string[]
  ledger: StocksLedgerEntry[]
  outcome: 'won' | 'failed' | 'bankrupt' | null
  stars: 0 | 1 | 2 | 3
  rankTitle: string
}

export type StocksAction =
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string }
  | { type: 'buy_asset'; ticker: StockTicker; amountVnd: number; feeFree?: boolean }
  | { type: 'sell_asset'; ticker: StockTicker; shareRatio: 0.5 | 1; feeFree?: boolean }
  | { type: 'toggle_order'; ticker: StockTicker; orderType: 'stop_loss' | 'take_profit' }
  | { type: 'subscribe_ipo'; amountVnd: number }
  | { type: 'deposit_savings'; amount: number }
  | { type: 'withdraw_savings'; amount: number }
  | { type: 'repay_debt'; amount: number }
  | { type: 'continue_round' }
