export type StockTicker =
  | 'VN30ETF'
  | 'VNB'
  | 'FOODMART'
  | 'POWERGRID'
  | 'TECHNOVA'
  | 'LANDCO'
  | 'BYTEVN'
  | 'SOLARX'
  | 'GOLD'

export type StockSector = 'etf' | 'bank' | 'consumer' | 'energy' | 'tech' | 'realestate' | 'safe'
export type AssetUnitKind = 'share' | 'etf' | 'chi'
export type StockTileKind = 'start' | 'stock' | 'news' | 'report' | 'bank' | 'gold' | 'ipo' | 'exchange' | 'event'
export type StocksPhase = 'setup' | 'rolling' | 'encounter' | 'round_report' | 'finished'
export type StocksStrategyId = 'cash_only' | 'defensive' | 'balanced'
export type MarketStance = 'offensive' | 'balanced' | 'defensive'
export type StopLossPct = 8 | 12 | 18
export type TakeProfitPct = 15 | 25 | 35

export interface StocksStrategySpec {
  id: StocksStrategyId
  name: string
  tagline: string
  allocationSummary: string
}

export interface TickerFundamentals {
  pe: number | null
  roePct: number | null
  debtToEquity: number | null
  ocfStatus: 'positive' | 'weak' | 'negative' | 'n/a'
  genZHint: string
}

export interface QuarterlyJournalEntry {
  targetRound: number
  committedAfterRound: number
  stance: MarketStance
  note: string
  vnxAtCommit: number
  nextRoundVnxDeltaPct?: number
  verdict?: 'aligned' | 'neutral' | 'missed'
}

export interface StockAssetDef {
  ticker: StockTicker
  name: string
  sector: StockSector
  sectorLabel: string
  unitKind: AssetUnitKind
  unitLabel: string
  lotSize: number
  initialPrice: number
  dividendBps: number
  valuationLabel: 'Rẻ' | 'Hợp lý' | 'Đắt'
  note: string
  isIpo?: boolean
  isSafeHaven?: boolean
  buySpreadPct?: number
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
  stopLossPct: StopLossPct | null
  takeProfitPct: TakeProfitPct | null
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
  kind: 'setup' | 'encounter' | 'trade' | 'order' | 'bank' | 'round_close'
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
  dividendGross: number
  dividendTaxPaid: number
  dividendIncome: number
  savingsInterest: number
  bondFundIncome: number
  marginInterestPaid: number
  debtInterestPaid: number
  obligationsPaid: number
  triggeredOrders: string[]
  marginCallMessages: string[]
  journalReview?: QuarterlyJournalEntry
  netWorthAfter: number
  holdingsCount: number
  advisorNote: string
}

export interface StocksRunState {
  schemaVersion: 2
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
  bondFund: number
  debt: number
  marginDebt: number
  marginCallsCount: number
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
  journal: QuarterlyJournalEntry[]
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
  | { type: 'select_strategy'; strategyId: StocksStrategyId }
  | { type: 'roll_dice' }
  | { type: 'resolve_encounter'; choiceId: string; lots?: number; amountVnd?: number; ticker?: StockTicker }
  | { type: 'buy_lots'; ticker: StockTicker; lots: number; feeFree?: boolean }
  | { type: 'buy_asset'; ticker: StockTicker; amountVnd: number; feeFree?: boolean }
  | { type: 'sell_asset'; ticker: StockTicker; shareRatio: 0.5 | 1; feeFree?: boolean }
  | {
      type: 'set_order_threshold'
      ticker: StockTicker
      orderType: 'stop_loss' | 'take_profit'
      pct: StopLossPct | TakeProfitPct | null
    }
  | { type: 'toggle_order'; ticker: StockTicker; orderType: 'stop_loss' | 'take_profit' }
  | { type: 'subscribe_ipo'; amountVnd: number }
  | { type: 'deposit_savings'; amount: number }
  | { type: 'withdraw_savings'; amount: number }
  | { type: 'deposit_bond_fund'; amount: number }
  | { type: 'withdraw_bond_fund'; amount: number }
  | { type: 'borrow_margin'; amount: number }
  | { type: 'repay_margin'; amount: number }
  | { type: 'repay_debt'; amount: number }
  | { type: 'continue_round'; nextStance?: MarketStance; journalNote?: string }
