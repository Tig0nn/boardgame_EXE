import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeStocksState } from './coach.ts'
import {
  STOCK_ASSET_BY_TICKER,
  STOCK_ASSETS,
  STOCK_ROUND_SCRIPTS,
  STOCK_TILES,
  STOCKS_RATES,
  STOCKS_STRATEGIES,
  STOCKS_WIN_GOALS,
} from './data.ts'
import type {
  MarketStance,
  QuarterlyJournalEntry,
  RoundMarketReport,
  StockEncounter,
  StockEncounterChoice,
  StockEncounterFact,
  StockHolding,
  StocksAction,
  StocksLedgerEntry,
  StocksRunState,
  StockTicker,
  StopLossPct,
  TakeProfitPct,
  TickerFundamentals,
} from './types.ts'

const INITIAL_OPENING_VNX = 1160
const INITIAL_OPENING_FG = 36

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}
const fmtAssetPrice = (ticker: StockTicker, price: number) =>
  ticker === 'GOLD' ? `${(price / 1_000_000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}M/chỉ` : `${(price / 1000).toFixed(1)}k`

function buildInitialPrices(): Record<StockTicker, number> {
  return Object.fromEntries(STOCK_ASSETS.map(a => [a.ticker, a.initialPrice])) as Record<StockTicker, number>
}

export function getTickerFundamentals(
  state: Pick<StocksRunState, 'round' | 'prices'>,
  ticker: StockTicker,
): TickerFundamentals {
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const live = state.prices[ticker] || def.initialPrice
  const ratio = def.initialPrice > 0 ? live / def.initialPrice : 1

  switch (ticker) {
    case 'VN30ETF':
      return {
        pe: Number((12.8 * ratio).toFixed(1)),
        roePct: 16.5,
        debtToEquity: 0.7,
        ocfStatus: 'positive',
        genZHint: 'Rổ 30 doanh nghiệp lớn nhất HOSE: tự động phân tán rủi ro ngành.',
      }
    case 'VNB':
      return {
        pe: Number((9.2 * ratio).toFixed(1)),
        roePct: 18.2,
        debtToEquity: 1.1,
        ocfStatus: 'positive',
        genZHint: 'Ngân hàng tăng trưởng tín dụng lành mạnh, trả cổ tức 4,5%/năm.',
      }
    case 'FOODMART':
      return {
        pe: Number((14.4 * ratio).toFixed(1)),
        roePct: 17.0,
        debtToEquity: 0.8,
        ocfStatus: 'positive',
        genZHint: 'Bán lẻ thu tiền mặt hằng ngày, giữ dòng tiền OCF dương ổn định.',
      }
    case 'POWERGRID':
      return {
        pe: Number((10.4 * ratio).toFixed(1)),
        roePct: 14.5,
        debtToEquity: 1.2,
        ocfStatus: 'positive',
        genZHint: 'Hạ tầng điện thiết yếu, cổ tức 6%/năm trả đều theo quý.',
      }
    case 'TECHNOVA':
      return {
        pe: Number((20.5 * ratio).toFixed(1)),
        roePct: 22.4,
        debtToEquity: 0.4,
        ocfStatus: 'positive',
        genZHint: 'Doanh nghiệp phần mềm ít vay nợ, tăng trưởng doanh thu thực tế tốt.',
      }
    case 'LANDCO':
      return {
        pe: Number((17.0 * ratio).toFixed(1)),
        roePct: 7.4,
        debtToEquity: Number((2.2 + Math.min(state.round, 4) * 0.3).toFixed(1)),
        ocfStatus: 'negative',
        genZHint: 'Lãi sổ sách cao nhưng dòng tiền OCF âm nhiều quý và hệ số nợ D/E vượt 2,5x.',
      }
    case 'BYTEVN':
      return {
        pe: Number((36.0 * ratio).toFixed(1)),
        roePct: 3.1,
        debtToEquity: 1.6,
        ocfStatus: 'weak',
        genZHint: 'P/E đang cao vượt trội (36x+) trong khi tỷ suất sinh lời ROE chỉ ~3%.',
      }
    case 'SOLARX':
      return {
        pe: Number((11.2 * ratio).toFixed(1)),
        roePct: 16.0,
        debtToEquity: 1.0,
        ocfStatus: 'positive',
        genZHint: 'Hợp đồng điện tái tạo dài hạn, dòng tiền OCF dương ổn định.',
      }
    case 'GOLD':
    default:
      return {
        pe: null,
        roePct: null,
        debtToEquity: null,
        ocfStatus: 'n/a',
        genZHint: 'Tính theo chỉ (~9,2M/chỉ, spread mua–bán 1,5%). Giữ giá trị khi sàn rung lắc.',
      }
  }
}

export function getAssetValuationLabel(state: Pick<StocksRunState, 'round' | 'prices'>, ticker: StockTicker): 'Rẻ' | 'Hợp lý' | 'Đắt' {
  const f = getTickerFundamentals(state, ticker)
  if (f.ocfStatus === 'negative' || (f.pe !== null && f.pe >= 32)) return 'Đắt'
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const ratio = state.prices[ticker] / def.initialPrice
  if (ratio <= 0.94) return 'Rẻ'
  if (ratio >= 1.32) return 'Đắt'
  return def.valuationLabel
}

export function computePortfolioValue(state: Pick<StocksRunState, 'holdings' | 'prices'>): number {
  return state.holdings.reduce((sum, h) => sum + h.shares * (state.prices[h.ticker] ?? 0), 0)
}

export function computeEligibleStockValue(state: Pick<StocksRunState, 'holdings' | 'prices'>): number {
  return state.holdings.reduce(
    (sum, h) => (h.ticker === 'GOLD' ? sum : sum + h.shares * (state.prices[h.ticker] ?? 0)),
    0,
  )
}

export function computeMarginLimit(state: Pick<StocksRunState, 'holdings' | 'prices'>): number {
  return Math.floor(computeEligibleStockValue(state) * STOCKS_RATES.marginMaxLtv)
}

export function computeMarginRatio(state: Pick<StocksRunState, 'holdings' | 'prices' | 'marginDebt'>): number {
  if (state.marginDebt <= 0) return 1
  const eligible = computeEligibleStockValue(state)
  if (eligible <= 0) return 0
  return (eligible - state.marginDebt) / eligible
}

export function computeBreakEvenPrice(avgCost: number, ticker: StockTicker): number {
  if (ticker === 'GOLD') {
    return Math.ceil(avgCost / (1 - STOCKS_RATES.goldSpreadPct))
  }
  const buyMult = 1 + STOCKS_RATES.brokerageFeePct
  const sellMult = 1 - STOCKS_RATES.brokerageFeePct - STOCKS_RATES.sellTaxPct
  return Math.ceil((avgCost * buyMult) / sellMult)
}

export function computeStocksLiquidationCash(
  state: Pick<StocksRunState, 'cash' | 'savings' | 'bondFund' | 'holdings' | 'prices'>,
): number {
  return state.cash + state.savings + state.bondFund + computePortfolioValue(state)
}

export function computeStocksNetWorth(
  state: Pick<StocksRunState, 'cash' | 'savings' | 'bondFund' | 'debt' | 'marginDebt' | 'pendingObligations' | 'holdings' | 'prices'>,
): number {
  return computeStocksLiquidationCash(state) - state.debt - (state.marginDebt ?? 0) - (state.pendingObligations ?? 0)
}

export function countActiveOrders(state: Pick<StocksRunState, 'holdings'>): number {
  return state.holdings.reduce((sum, h) => sum + (h.stopLossPct !== null ? 1 : 0) + (h.takeProfitPct !== null ? 1 : 0), 0)
}

function estLotsShares(budgetVnd: number, price: number, lotSize: number): number {
  if (price <= 0 || lotSize <= 0 || budgetVnd <= 0) return 0
  const lots = Math.floor(budgetVnd / (price * lotSize))
  return lots * lotSize
}

function addFeed(state: Pick<StocksRunState, 'feed'>, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 16)
}

function appendLedger(
  before: StocksRunState,
  after: StocksRunState,
  meta: {
    tileName: string
    kind: StocksLedgerEntry['kind']
    title: string
    decision: string
    note: string
  },
): StocksRunState {
  const prevLedger = after.ledger ?? before.ledger ?? []
  const seq = (prevLedger[0]?.seq ?? 0) + 1
  const cashDelta = after.cash - before.cash
  const obl = after.pendingObligations ?? 0
  const entry: StocksLedgerEntry = {
    seq,
    round: after.round,
    tileName: meta.tileName,
    kind: meta.kind,
    title: meta.title,
    decision: meta.decision,
    cashBefore: before.cash,
    cashAfter: after.cash,
    cashDelta,
    debtAfter: after.debt + after.marginDebt,
    netWorthAfter: computeStocksNetWorth(after),
    obligationAfter: obl,
    note: meta.note,
  }
  return {
    ...after,
    ledger: [entry, ...prevLedger].slice(0, 40),
  }
}

function buildStocksFacts(state: StocksRunState, extra: StockEncounterFact[] = []): StockEncounterFact[] {
  const netWorth = computeStocksNetWorth(state)
  const distinct = state.holdings.filter(h => h.shares > 0).length
  const pendingObl = state.pendingObligations ?? 0
  const marginPct = Math.round(computeMarginRatio(state) * 100)
  const base: StockEncounterFact[] = [
    {
      label: 'Tiền mặt giao dịch',
      value: shortM(state.cash),
      tone: state.cash < 5_000_000 ? 'negative' : 'positive',
    },
    {
      label: 'TS Ròng · Số tài sản',
      value: `${shortM(netWorth)} · ${distinct}/3 mã`,
      tone: distinct >= 3 ? 'positive' : 'neutral',
    },
    pendingObl > 0
      ? {
          label: 'Nghĩa vụ chốt quý',
          value: `−${shortM(pendingObl)}`,
          tone: 'negative',
        }
      : state.marginDebt > 0
        ? {
            label: 'Nợ Margin · Tỷ lệ',
            value: `${shortM(state.marginDebt)} · ${marginPct}%`,
            tone: marginPct < 45 ? 'negative' : 'neutral',
          }
        : {
            label: 'VNX · Tâm lý F&G',
            value: `${state.vnxIndex} · F&G ${state.fearGreed}`,
            tone: state.fearGreed >= 75 ? 'negative' : 'neutral',
          },
  ]
  return [...base, ...extra]
}

function enrichChoices(
  state: StocksRunState,
  rawChoices: StockEncounterChoice[],
): StockEncounterChoice[] {
  const curObl = state.pendingObligations ?? 0
  return rawChoices.map(ch => {
    const chips: string[] = [...(ch.impactChips ?? [])]
    if (ch.cost && ch.cost > 0) {
      chips.push(`Tiền còn ${shortM(Math.max(0, state.cash - ch.cost))}`)
    } else if (ch.gain && ch.gain > 0) {
      chips.push(`Tiền lên ${shortM(state.cash + ch.gain)}`)
    }
    if (ch.obligation && ch.obligation > 0) {
      chips.push(`Chốt quý −${shortM(curObl + ch.obligation)}`)
    }
    return { ...ch, impactChips: chips }
  })
}

export function createStocksRun(
  seed = '',
  carryover?: { startingCash?: number; initialDebt?: number },
): StocksRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  const startingCash = Number.isFinite(carryover?.startingCash) ? Math.max(0, Math.round(carryover!.startingCash!)) : 120_000_000
  const initialDebt = Number.isFinite(carryover?.initialDebt) ? Math.max(0, Math.round(carryover!.initialDebt!)) : 0
  const initialPrices = buildInitialPrices()

  return {
    schemaVersion: 2,
    chapterId: 'chapter-3',
    seed: internalSeed,
    rng: hashSeed(internalSeed),
    round: 1,
    totalRounds: STOCKS_WIN_GOALS.totalRounds,
    turnsInRound: 0,
    phase: 'setup',
    position: 0,
    lastDice: null,
    startingCash,
    initialDebt,
    cash: startingCash,
    savings: 0,
    bondFund: 0,
    debt: initialDebt,
    marginDebt: 0,
    marginCallsCount: 0,
    pendingObligations: 0,
    vnxIndex: INITIAL_OPENING_VNX,
    fearGreed: INITIAL_OPENING_FG,
    vnxHistory: [INITIAL_OPENING_VNX],
    prices: { ...initialPrices },
    prevPrices: { ...initialPrices },
    holdings: [],
    ipoAvailable: false,
    ipoSubscribed: false,
    clues: [],
    journal: [],
    pendingEncounter: null,
    lastRoundReport: null,
    reports: [],
    feed: ['Chọn chiến lược vốn khởi đầu (Quý 1/6 · Sàn HOSE 2026) trước khi tung xúc xắc.'],
    ledger: [],
    outcome: null,
    stars: 0,
    rankTitle: '',
  }
}

function applyBuyLots(
  state: StocksRunState,
  ticker: StockTicker,
  lots: number,
  feeFree = false,
): StocksRunState {
  const cleanLots = Math.floor(lots)
  if (cleanLots <= 0 || state.cash <= 0) return state
  if (ticker === 'SOLARX' && !state.ipoAvailable && state.round < 2) return state
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const price = state.prices[ticker]
  if (!price || price <= 0) return state

  const shares = cleanLots * def.lotSize
  const feeRate = feeFree || ticker === 'GOLD' ? 0 : STOCKS_RATES.brokerageFeePct
  const gross = shares * price
  const fee = Math.round(gross * feeRate)
  const totalSpend = gross + fee
  if (totalSpend > state.cash) return state

  const existing = state.holdings.find(h => h.ticker === ticker)
  const nextHoldings: StockHolding[] = existing
    ? state.holdings.map(h =>
        h.ticker === ticker
          ? {
              ...h,
              avgCost: Math.round((h.shares * h.avgCost + gross) / (h.shares + shares)),
              shares: h.shares + shares,
            }
          : h,
      )
    : [
        ...state.holdings,
        {
          ticker,
          shares,
          avgCost: price,
          stopLossPct: null,
          takeProfitPct: null,
          stopLossActive: false,
          takeProfitActive: false,
        },
      ]

  const unitTag = ticker === 'GOLD' ? `${shares} chỉ` : `${shares.toLocaleString('vi-VN')} ${def.unitLabel}`
  return {
    ...state,
    cash: state.cash - totalSpend,
    holdings: nextHoldings,
    feed: addFeed(
      state,
      `Mua ${unitTag} ${ticker} (${fmtAssetPrice(ticker, price)}${fee > 0 ? `, phí ${vnd(fee)}` : ', 0% phí'}).`,
    ),
  }
}

function applyBuyAsset(state: StocksRunState, ticker: StockTicker, amountVnd: number, feeFree = false): StocksRunState {
  if (amountVnd <= 0 || state.cash <= 0) return state
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const price = state.prices[ticker]
  if (!price || price <= 0) return state
  const feeRate = feeFree || ticker === 'GOLD' ? 0 : STOCKS_RATES.brokerageFeePct
  const lotPriceWithFee = def.lotSize * price * (1 + feeRate)
  const budget = Math.min(amountVnd, state.cash)
  let lots = Math.floor(budget / lotPriceWithFee)
  while (lots > 0) {
    const g = lots * def.lotSize * price
    if (g + Math.round(g * feeRate) <= state.cash) break
    lots -= 1
  }
  if (lots <= 0) return state
  return applyBuyLots(state, ticker, lots, feeFree)
}

function computeSellProceeds(ticker: StockTicker, shares: number, price: number, feeFree: boolean) {
  if (ticker === 'GOLD') {
    const effectivePrice = Math.round(price * (1 - STOCKS_RATES.goldSpreadPct))
    const gross = shares * effectivePrice
    return { gross, fee: 0, tax: 0, netProceeds: gross }
  }
  const gross = shares * price
  const fee = feeFree ? 0 : Math.round(gross * STOCKS_RATES.brokerageFeePct)
  const tax = Math.round(gross * STOCKS_RATES.sellTaxPct)
  return { gross, fee, tax, netProceeds: Math.max(0, gross - fee - tax) }
}

function applySellShares(state: StocksRunState, ticker: StockTicker, sellSharesRaw: number, feeFree = false): StocksRunState {
  const existing = state.holdings.find(h => h.ticker === ticker && h.shares > 0)
  if (!existing) return state
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const price = state.prices[ticker]
  const cleanLots = Math.floor(sellSharesRaw / def.lotSize)
  const sellShares = Math.min(existing.shares, cleanLots * def.lotSize)
  if (sellShares <= 0) return state

  const { netProceeds } = computeSellProceeds(ticker, sellShares, price, feeFree)
  const remaining = existing.shares - sellShares
  const nextHoldings = remaining > 0
    ? state.holdings.map(h => (h.ticker === ticker ? { ...h, shares: remaining } : h))
    : state.holdings.filter(h => h.ticker !== ticker)

  const detailCost = ticker === 'GOLD'
    ? 'spread 1,5%'
    : `${feeFree ? '0% phí' : 'phí 0,15%'} + thuế 0,1%`
  return {
    ...state,
    cash: state.cash + netProceeds,
    holdings: nextHoldings,
    feed: addFeed(state, `Bán ${sellShares.toLocaleString('vi-VN')} ${def.unitLabel} ${ticker} thu +${vnd(netProceeds)} (${detailCost}).`),
  }
}

function applySellAsset(state: StocksRunState, ticker: StockTicker, shareRatio: 0.5 | 1, feeFree = false): StocksRunState {
  const existing = state.holdings.find(h => h.ticker === ticker && h.shares > 0)
  if (!existing) return state
  const def = STOCK_ASSET_BY_TICKER[ticker]

  let sellShares = existing.shares
  if (shareRatio < 1) {
    const halfLots = Math.floor((existing.shares * shareRatio) / def.lotSize)
    sellShares = halfLots >= 1 ? halfLots * def.lotSize : existing.shares
  }

  return applySellShares(state, ticker, sellShares, feeFree)
}

function buildTileEncounter(state: StocksRunState, tileId: number, rollRand: number): StockEncounter {
  const tile = STOCK_TILES[tileId] ?? STOCK_TILES[0]
  const id = `stk-r${state.round}-t${tileId}-${state.turnsInRound}`

  if ((tile.kind === 'stock' || tile.kind === 'gold') && tile.ticker) {
    const asset = STOCK_ASSET_BY_TICKER[tile.ticker]
    const livePrice = state.prices[tile.ticker]
    const valuation = getAssetValuationLabel(state, tile.ticker)
    const f = getTickerFundamentals(state, tile.ticker)
    const held = state.holdings.find(h => h.ticker === tile.ticker && h.shares > 0)
    const sellEst = held ? computeSellProceeds(tile.ticker, held.shares, livePrice, true).netProceeds : 0

    const s20 = estLotsShares(22_000_000, livePrice, asset.lotSize) || asset.lotSize
    const s40 = estLotsShares(40_000_000, livePrice, asset.lotSize) || asset.lotSize * 2
    const cost20 = s20 * livePrice
    const cost40 = s40 * livePrice
    const qDiv20 = Math.round(cost20 * (asset.dividendBps / 10_000 / 4) * (1 - STOCKS_RATES.dividendTaxPct))

    const unitStr20 = `${s20.toLocaleString('vi-VN')} ${asset.unitLabel}`
    const unitStr40 = `${s40.toLocaleString('vi-VN')} ${asset.unitLabel}`

    const choices: StockEncounterChoice[] = [
      {
        id: 'buy_25m',
        label: `Mua ${unitStr20} ${tile.ticker} (−${shortM(cost20)} · 0% phí)`,
        detail: `${f.genZHint}`,
        cost: cost20,
        impactChips: [
          `+${unitStr20}`,
          tile.ticker === 'GOLD' ? 'Không tốn phí' : '0% phí MG',
          ...(qDiv20 > 0 ? [`Cổ tức ~+${Math.round(qDiv20 / 1000)}k/quý`] : []),
        ],
      },
      {
        id: 'buy_45m',
        label: `Mua mạnh ${unitStr40} ${tile.ticker} (−${shortM(cost40)} · 0% phí)`,
        detail: `${asset.sectorLabel} · Định giá: ${valuation}.`,
        cost: cost40,
        impactChips: [`+${unitStr40}`, '0% phí MG'],
      },
    ]
    if (held) {
      choices.push({
        id: 'sell_all',
        label: `Bán hết ${held.shares.toLocaleString('vi-VN')} ${asset.unitLabel} ${tile.ticker} (+${shortM(sellEst)})`,
        detail: tile.ticker === 'GOLD'
          ? 'Áp dụng giá thu mua Vàng SJC (spread 1,5%).'
          : 'Miễn 0% phí môi giới tại ô, trừ thuế bán 0,1% theo luật.',
        gain: sellEst,
        impactChips: [`Bán hết ${tile.ticker}`, tile.ticker === 'GOLD' ? 'Spread 1,5%' : 'Thuế 0,1%'],
      })
      if (held.stopLossPct === null && countActiveOrders(state) < STOCKS_WIN_GOALS.maxConditionalOrders) {
        choices.push({
          id: 'enable_sl_12',
          label: `Bật Cắt Lỗ tự động −12% cho ${tile.ticker} (0đ)`,
          detail: 'Tự động bán bảo vệ vốn nếu giá giảm chạm −12% so với giá vốn.',
          impactChips: ['Cắt lỗ −12%', '0đ'],
        })
      }
    }
    choices.push({ id: 'skip', label: 'Quan sát thêm, không giao dịch', detail: 'Giữ nguyên tiền mặt.', impactChips: ['Giữ tiền mặt'] })
    return {
      id,
      tileId,
      kind: tile.kind,
      ticker: tile.ticker,
      title: `${asset.name} (${tile.ticker})`,
      description: `${asset.note}`,
      facts: buildStocksFacts(state, [
        {
          label: `Giá · Định giá ${tile.ticker}`,
          value: `${fmtAssetPrice(tile.ticker, livePrice)} · ${valuation}`,
          tone: valuation === 'Rẻ' ? 'positive' : valuation === 'Đắt' ? 'negative' : 'neutral',
        },
        f.pe !== null
          ? {
              label: 'P/E · ROE · OCF',
              value: `${f.pe}x · ${f.roePct}% · ${f.ocfStatus === 'positive' ? 'OCF Dương' : f.ocfStatus === 'negative' ? 'OCF Âm' : 'OCF Yếu'}`,
              tone: f.ocfStatus === 'negative' || f.pe >= 35 ? 'negative' : 'positive',
            }
          : {
              label: 'Đang nắm giữ',
              value: `${held ? held.shares : 0} ${asset.unitLabel}`,
              tone: held ? 'positive' : 'neutral',
            },
      ]),
      choices: enrichChoices(state, choices),
    }
  }

  if (tile.kind === 'ipo') {
    if (state.round === 2 && state.ipoAvailable && !state.ipoSubscribed) {
      const s30 = estLotsShares(30_000_000, state.prices.SOLARX, 100)
      const s15 = estLotsShares(14_000_000, state.prices.SOLARX, 100)
      const cost30 = s30 * state.prices.SOLARX
      const cost15 = s15 * state.prices.SOLARX
      return {
        id,
        tileId,
        kind: 'ipo',
        ticker: 'SOLARX',
        title: 'Mở Bán IPO · SolarX (Năng Lượng Xanh)',
        description: 'SOLARX chào sàn 20.000đ/cp theo lô 100 cp. P/E khởi điểm 11,2x, dòng tiền OCF dương từ hợp đồng điện tái tạo.',
        facts: buildStocksFacts(state, [
          { label: 'Giá IPO SOLARX', value: '20.0k/cp (Lô 100 · 0% phí)', tone: 'positive' },
        ]),
        choices: enrichChoices(state, [
          { id: 'ipo_30m', label: `Đăng ký ${s30.toLocaleString('vi-VN')} cp SOLARX (−${shortM(cost30)})`, detail: 'Ưu đãi IPO miễn phí giao dịch.', cost: cost30, impactChips: [`+${s30} cp SOLARX`, '0% phí'] },
          { id: 'ipo_15m', label: `Đăng ký thăm dò ${s15.toLocaleString('vi-VN')} cp SOLARX (−${shortM(cost15)})`, detail: 'Phân bổ thử nghiệm một phần vốn.', cost: cost15, impactChips: [`+${s15} cp SOLARX`, '0% phí'] },
          { id: 'skip', label: 'Bỏ qua đợt IPO này', detail: 'Chờ cơ hội khác.', impactChips: ['Giữ tiền mặt'] },
        ]),
      }
    }

    const etfPrice = state.prices.VN30ETF
    const etfLotsShares = estLotsShares(20_000_000, etfPrice, 100) || 100
    const etfCost = etfLotsShares * etfPrice
    const netAdd = Math.max(0, etfCost - 5_000_000)
    return {
      id,
      tileId,
      kind: 'ipo',
      title: 'Quyền Lợi Nhà Đầu Tư · Thưởng & VN30ETF 0%',
      description: 'Nhận hoàn phí giao dịch +5.000.000 VND hoặc ghép mua ngay rổ 30 mã VN30ETF với 0% phí.',
      facts: buildStocksFacts(state, [
        { label: 'Giá VN30ETF hiện tại', value: fmtAssetPrice('VN30ETF', etfPrice), tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'opp_bonus', label: 'Nhận hoàn phí tiền mặt +5M', detail: 'Cộng trực tiếp +5.000.000 VND vào tài khoản.', gain: 5_000_000, impactChips: ['+5M tiền mặt'] },
        { id: 'opp_reinvest_etf', label: `Nhận +5M & Mua ${etfLotsShares.toLocaleString('vi-VN')} ccq VN30ETF (chi thêm ${shortM(netAdd)})`, detail: 'Phân tán vốn ngay vào rổ 30 doanh nghiệp lớn.', cost: netAdd, impactChips: [`+${etfLotsShares} VN30ETF`, '0% phí'] },
        { id: 'skip', label: 'Đi tiếp trên sàn', detail: 'Quay lại tung xúc xắc.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }

  if (tile.kind === 'exchange') {
    const sEtf = estLotsShares(25_000_000, state.prices.VN30ETF, 100)
    const sPower = estLotsShares(25_000_000, state.prices.POWERGRID, 100)
    const goldChi = Math.max(1, Math.floor(20_000_000 / state.prices.GOLD))
    const costEtf = sEtf * state.prices.VN30ETF
    const costPower = sPower * state.prices.POWERGRID
    const costGold = goldChi * state.prices.GOLD
    return {
      id,
      tileId,
      kind: 'exchange',
      title: 'Sàn Giao Dịch HOSE · Lệnh Lô Chẵn 0% Phí',
      description: 'Đặt lệnh ngay tại quầy trung tâm theo đúng lô 100 cp hoặc Vàng chỉ với 0% phí môi giới.',
      facts: buildStocksFacts(state, [
        { label: 'VN30ETF / Power / Vàng', value: `${(state.prices.VN30ETF / 1000).toFixed(0)}k / ${(state.prices.POWERGRID / 1000).toFixed(0)}k / ${(state.prices.GOLD / 1_000_000).toFixed(1)}M`, tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'ex_etf', label: `Mua ${sEtf} ccq VN30ETF (−${shortM(costEtf)})`, detail: 'Rổ 30 mã đầu ngành giảm rủi ro chọn sai cổ phiếu.', cost: costEtf, impactChips: [`+${sEtf} VN30ETF`, '0% phí'] },
        { id: 'ex_powergrid', label: `Mua ${sPower} cp POWERGRID (−${shortM(costPower)})`, detail: 'Cổ tức tiền mặt 6%/năm, giữ giá ổn định.', cost: costPower, impactChips: [`+${sPower} POWERGRID`, '0% phí'] },
        { id: 'ex_gold', label: `Mua ${goldChi} chỉ Vàng SJC (−${shortM(costGold)})`, detail: 'Tài sản phòng thủ giúp cân bằng rủi ro cổ phiếu.', cost: costGold, impactChips: [`+${goldChi} chỉ GOLD`, '0% phí'] },
        { id: 'skip', label: 'Chỉ xem bảng giá, đi tiếp', detail: 'Quan sát thêm rồi đi tiếp.', impactChips: ['Giữ tiền mặt'] },
      ]),
    }
  }

  if (tile.kind === 'report') {
    const focusTicker: StockTicker = tileId === 4 ? 'LANDCO' : 'BYTEVN'
    const f = getTickerFundamentals(state, focusTicker)
    const heldTarget = state.holdings.find(h => h.ticker === focusTicker && h.shares > 0)
    const clueMsg = tileId === 4
      ? `Soi BCTC LANDCO: Hệ số Nợ/Vốn D/E đạt ${f.debtToEquity}x trong khi Dòng tiền kinh doanh (OCF) âm — lợi nhuận chủ yếu đến từ ghi sổ.`
      : `Báo cáo định giá BYTEVN: P/E lên tới ${f.pe}x trong khi ROE chỉ đạt ${f.roePct}% — mức giá đang bỏ rất xa năng lực tạo lãi thật.`
    const gChi = Math.max(1, Math.floor(19_000_000 / state.prices.GOLD))
    const goldSpend = Math.max(0, gChi * state.prices.GOLD - 2_000_000)

    const rawReportChoices: StockEncounterChoice[] = [
      { id: 'save_clue', label: 'Lưu hồ sơ phân tích & Nhận +2M hoàn phí', detail: 'Ghi chú trực tiếp vào Nhật ký cảnh báo tài chính.', gain: 2_000_000, impactChips: ['+2M tiền mặt', 'Lưu ghi chú'] },
      { id: 'clue_buy_gold', label: `Lưu ghi chú (+2M) & Chốt ${gChi} chỉ Vàng SJC`, detail: `Tăng lớp đệm phòng thủ (+${gChi} chỉ GOLD, chi ròng ${shortM(goldSpend)}).`, cost: goldSpend, impactChips: [`+${gChi} chỉ GOLD`, 'Lưu ghi chú'] },
    ]
    if (heldTarget) {
      const exitProceeds = computeSellProceeds(focusTicker, heldTarget.shares, state.prices[focusTicker], true).netProceeds
      rawReportChoices.push({
        id: 'clue_exit_trap',
        label: `Lưu ghi chú (+2M) & Bán toàn bộ ${focusTicker} (+${shortM(exitProceeds + 2_000_000)})`,
        detail: `Cơ cấu thoát ${heldTarget.shares.toLocaleString('vi-VN')} cp ${focusTicker} 0% phí (đã tính thuế 0,1%).`,
        gain: exitProceeds + 2_000_000,
        impactChips: [`Thoát ${focusTicker}`, '0% phí'],
      })
    }
    return {
      id,
      tileId,
      kind: tile.kind,
      title: tile.name,
      description: clueMsg,
      facts: buildStocksFacts(state, [
        { label: `Dữ liệu ${focusTicker}`, value: heldTarget ? `Đang giữ ${heldTarget.shares} cp` : `P/E ${f.pe}x · D/E ${f.debtToEquity}x`, tone: heldTarget ? 'negative' : 'neutral' },
      ]),
      choices: enrichChoices(state, rawReportChoices),
    }
  }

  if (tile.kind === 'bank') {
    const curObl = state.pendingObligations ?? 0
    const choices: StockEncounterChoice[] = [
      { id: 'bank_bond', label: 'Mua Quỹ Trái Phiếu +15M (1,8%/quý)', detail: 'Lãi suất ~7,2%/năm, thanh khoản linh hoạt theo quý.', cost: 15_000_000, impactChips: ['Trái phiếu +15M', '+270k/quý'] },
      { id: 'bank_save', label: 'Gửi Tiết Kiệm Dự Phòng +15M (1,25%/quý)', detail: 'Kênh an toàn tuyệt đối ~5%/năm, rút tức thì.', cost: 15_000_000, impactChips: ['Tiết kiệm +15M'] },
    ]
    if (state.savings > 0) {
      choices.push({
        id: 'bank_withdraw_savings',
        label: `Rút hết Tiết kiệm (+${shortM(state.savings)})`,
        detail: 'Chuyển toàn bộ tiền tiết kiệm về tiền mặt giao dịch ngay lập tức.',
        gain: state.savings,
        impactChips: ['Rút tiết kiệm'],
      })
    }
    if (computeMarginLimit(state) - state.marginDebt >= 10_000_000) {
      choices.push({
        id: 'bank_borrow_margin',
        label: 'Vay Margin +10M (3%/quý · Call < 35%)',
        detail: 'Tăng sức mua ký quỹ trên tài sản cổ phiếu (chú ý giữ tỷ lệ ký quỹ ≥ 35%).',
        gain: 10_000_000,
        impactChips: ['Margin +10M', 'Lãi 3%/quý'],
      })
    }
    if (state.marginDebt > 0) {
      const mRepay = Math.min(state.marginDebt, 15_000_000)
      choices.push({ id: 'bank_repay_margin', label: `Giảm nợ Margin −${shortM(mRepay)}`, detail: 'Tiết kiệm lãi vay ký quỹ 3%/quý và tăng khoảng cách an toàn.', cost: mRepay, impactChips: [`Margin −${shortM(mRepay)}`] })
    }
    if (state.debt > 0) {
      const repayAmt = Math.min(state.debt, 15_000_000)
      choices.push({ id: 'bank_repay', label: `Trả bớt ${shortM(repayAmt)} nợ Chương 2`, detail: 'Giảm lãi 1,5%/quý.', cost: repayAmt, impactChips: [`Nợ cũ −${shortM(repayAmt)}`] })
    }
    if (curObl > 0) {
      choices.push({ id: 'bank_clear_obl', label: `Tất toán sớm nghĩa vụ (${shortM(curObl)})`, detail: 'Trả hết khoản hoãn về Xuất Phát ngay.', cost: curObl, impactChips: ['Xóa nghĩa vụ'] })
    }
    choices.push({ id: 'skip', label: 'Tiếp tục giao dịch', detail: 'Quay lại bàn cờ.', impactChips: ['Giữ nguyên'] })
    return {
      id,
      tileId,
      kind: 'bank',
      title: tile.name,
      description: `Tiền mặt: ${vnd(state.cash)} · Tiết kiệm: ${vnd(state.savings)} · Trái phiếu: ${vnd(state.bondFund)} · Tổng nợ: ${vnd(state.debt + state.marginDebt)}.`,
      facts: buildStocksFacts(state, [
        { label: 'Tiết kiệm + Trái phiếu', value: shortM(state.savings + state.bondFund), tone: 'positive' },
        { label: 'Margin (3%/quý) + Nợ cũ', value: shortM(state.marginDebt + state.debt), tone: state.marginDebt + state.debt > 0 ? 'negative' : 'neutral' },
      ]),
      choices: enrichChoices(state, choices),
    }
  }

  if (tile.kind === 'news') {
    if (rollRand < 0.22) {
      const vnbShares = estLotsShares(20_000_000, state.prices.VNB, 100)
      const byteShares = estLotsShares(15_000_000, state.prices.BYTEVN, 100)
      const costVnb = vnbShares * state.prices.VNB
      const costByte = byteShares * state.prices.BYTEVN
      const byteF = getTickerFundamentals(state, 'BYTEVN')
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Sóng Tin Đồn Mạng Xã Hội Về ByteVN',
        description: 'Nhiều hội nhóm hô hào "BYTEVN sắp tăng gấp 3". Bạn đọc số liệu cơ bản và phản ứng thế nào?',
        facts: buildStocksFacts(state, [
          { label: 'Chỉ số BYTEVN', value: `P/E ${byteF.pe}x · ROE ${byteF.roePct}%`, tone: 'negative' },
        ]),
        choices: enrichChoices(state, [
          { id: 'ignore_hype', label: 'Bỏ qua tin đồn, lưu checklist đọc P/E & ROE', detail: 'Chỉ mua cổ phiếu khi hiểu rõ nội tại và định giá.', impactChips: ['An toàn'] },
          { id: 'news_buy_vnb', label: `Chọn doanh nghiệp P/E thấp: Mua ${vnbShares} cp VNB (−${shortM(costVnb)})`, detail: 'Ngân hàng VNB có ROE 18%, cổ tức 4,5%/năm, 0% phí.', cost: costVnb, impactChips: [`+${vnbShares} VNB`, '0% phí'] },
          { id: 'buy_25m_bytevn', label: `Thử mua theo sóng ${byteShares} cp BYTEVN (−${shortM(costByte)})`, detail: `P/E đang ở ${byteF.pe}x, ROE ${byteF.roePct}% — cân nhắc bật Cắt Lỗ.`, cost: costByte, impactChips: [`+${byteShares} BYTEVN`, 'Biến động lớn'] },
        ]),
      }
    }
    if (rollRand < 0.44) {
      const gChi = Math.max(1, Math.floor(20_000_000 / state.prices.GOLD))
      const gCost = gChi * state.prices.GOLD
      const fShares = estLotsShares(20_000_000, state.prices.FOODMART, 100)
      const fCost = fShares * state.prices.FOODMART
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Bản Tin Cân Bằng Danh Mục',
        description: 'Góc nhìn chuyên gia Gen Z: Luôn đa dạng ít nhất 3 nhóm tài sản và giữ phần phòng thủ bằng Vàng hoặc Tiêu dùng thiết yếu.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'buy_20m_gold', label: `Mua ${gChi} chỉ Vàng SJC (−${shortM(gCost)})`, detail: 'Tích sản trú ẩn theo chỉ vàng thật.', cost: gCost, impactChips: [`+${gChi} chỉ GOLD`, 'Phòng thủ'] },
          { id: 'news_buy_foodmart', label: `Mua ${fShares} cp FOODMART (−${shortM(fCost)})`, detail: 'Bán lẻ thiết yếu, dòng tiền dương bền vững.', cost: fCost, impactChips: [`+${fShares} FOODMART`, '0% phí'] },
          { id: 'skip', label: 'Ghi nhớ bản tin', detail: 'Quay lại bàn cờ.', impactChips: ['Giữ tiền mặt'] },
        ]),
      }
    }
    if (rollRand < 0.66) {
      const pShares = estLotsShares(20_000_000, state.prices.POWERGRID, 100)
      const eShares = estLotsShares(20_000_000, state.prices.VN30ETF, 100)
      const pCost = pShares * state.prices.POWERGRID
      const eCost = eShares * state.prices.VN30ETF
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Bản Tin Cổ Tức & Tích Sản ETF',
        description: 'Nhóm tiện ích điện chia cổ tức tiền mặt định kỳ và chứng chỉ quỹ VN30ETF thu hút dòng vốn đều hàng tháng.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'news_buy_powergrid', label: `Mua ${pShares} cp POWERGRID (−${shortM(pCost)})`, detail: 'Cổ tức 6%/năm (trừ thuế 5% tại nguồn), 0% phí.', cost: pCost, impactChips: [`+${pShares} POWERGRID`, '0% phí'] },
          { id: 'news_buy_etf', label: `Mua ${eShares} ccq VN30ETF (−${shortM(eCost)})`, detail: 'Tích sản rổ 30 doanh nghiệp lớn nhất HOSE.', cost: eCost, impactChips: [`+${eShares} VN30ETF`, '0% phí'] },
          { id: 'skip', label: 'Theo dõi thêm', detail: 'Không phát sinh giao dịch.', impactChips: ['Giữ nguyên'] },
        ]),
      }
    }
    if (rollRand < 0.84) {
      const tShares = estLotsShares(20_000_000, state.prices.TECHNOVA, 100)
      const tCost = tShares * state.prices.TECHNOVA
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Mùa Công Bố Báo Cáo Tài Chính Quý',
        description: 'Số liệu BCTC cho thấy sự phân hóa mạnh giữa doanh nghiệp có Dòng tiền OCF dương và doanh nghiệp tăng nợ D/E cao.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'news_research_bonus', label: 'Tự đọc BCTC & Ghi chú tiêu chí (+3M hoàn phí)', detail: 'Ưu tiên mã OCF dương, ROE > 14% và nợ thấp.', gain: 3_000_000, impactChips: ['+3M tiền mặt'] },
          { id: 'news_buy_technova', label: `Mua ${tShares} cp TECHNOVA (−${shortM(tCost)} · 0% phí)`, detail: 'Phần mềm xuất khẩu tăng trưởng thật, D/E thấp (0,4x).', cost: tCost, impactChips: [`+${tShares} TECHNOVA`, '0% phí'] },
          { id: 'skip', label: 'Đi tiếp trên sàn', detail: 'Giữ nguyên danh mục.', impactChips: ['Giữ nguyên'] },
        ]),
      }
    }
    const gChi = Math.max(1, Math.floor(20_000_000 / state.prices.GOLD))
    const gCost = gChi * state.prices.GOLD
    return {
      id,
      tileId,
      kind: 'news',
      title: 'Nhịp Hưng Phấn Cao Trên Sàn',
      description: 'Chỉ số tâm lý tăng nóng khi nhiều nhà đầu tư dùng đòn bẩy Margin cao. Hãy rà soát lại tỷ lệ an toàn.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'news_save_cash', label: 'Chuyển 20M vào Quỹ Trái Phiếu (1,8%/quý)', detail: 'Tạo lớp đệm sinh lời ổn định chống biến động.', cost: 20_000_000, impactChips: ['Trái phiếu +20M'] },
        { id: 'buy_20m_gold', label: `Mua ${gChi} chỉ Vàng SJC phòng thủ (−${shortM(gCost)})`, detail: 'Giảm rủi ro khi thị trường biến động.', cost: gCost, impactChips: [`+${gChi} chỉ GOLD`, '0% phí'] },
        { id: 'skip', label: 'Giữ tiền mặt & theo dõi Túi đồ', detail: 'Không tốn chi phí.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }

  // 6 Biến cố thị trường đa lựa chọn không spoiler
  if (rollRand < 0.18) {
    const pShares = estLotsShares(18_000_000, state.prices.POWERGRID, 100) || 100
    const pCost = pShares * state.prices.POWERGRID
    const topup = Math.max(0, pCost - 5_700_000)
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Cổ Tức Đặc Biệt & Tái Đầu Tư 0%',
      description: 'Các doanh nghiệp hạ tầng chia thưởng cổ tức đặc biệt cuối kỳ.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_div', label: 'Nhận tiền mặt thưởng +5.7M (sau thuế 5%)', detail: '6.0M gộp trừ 300k thuế cổ tức 5% = +5.7M thực nhận.', gain: 5_700_000, impactChips: ['+5.7M mặt'] },
        { id: 'ev_reinvest_power', label: `Tái đầu tư vào ${pShares} cp POWERGRID (chi thêm ${shortM(topup)})`, detail: 'Dùng tiền thưởng ghép tiền mặt mua thêm mã cổ tức 6%/năm 0% phí.', cost: topup, impactChips: [`+${pShares} POWERGRID`, '0% phí'] },
      ]),
    }
  }
  if (rollRand < 0.36) {
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Phí Lưu Ký VSDC & Kiểm Toán Tài Khoản',
      description: 'Trung tâm Lưu ký (VSDC) thu phí lưu ký chứng khoán định kỳ. Bạn muốn trả ngay hay hoãn về Xuất Phát?',
      facts: buildStocksFacts(state, [
        { label: 'Trả ngay vs Hoãn cuối quý', value: '3M ngay vs 3.6M tại Xuất Phát', tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'ev_fee', label: 'Hoàn tất phí ngay (−3M)', detail: 'Không phát sinh thêm phụ phí cuối quý.', cost: 3_000_000, impactChips: ['Sạch nghĩa vụ'] },
        { id: 'ev_fee_defer', label: 'Hoãn thu về Xuất Phát (0đ + 3.6M)', detail: 'Giữ 3M tiền mặt giao dịch ngay, trả 3.6M khi chốt quý.', obligation: 3_600_000, impactChips: ['Giữ +3M mặt'] },
      ]),
    }
  }
  if (rollRand < 0.54) {
    const fShares = estLotsShares(16_000_000, state.prices.FOODMART, 100) || 100
    const fCost = fShares * state.prices.FOODMART
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Điều Chỉnh Lãi Suất Trái Phiếu & Huy Động',
      description: 'Lợi suất trái phiếu doanh nghiệp đầu ngành trở nên hấp dẫn hơn so với giai đoạn trước.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_rate_save', label: 'Chuyển 15M sang Quỹ Trái Phiếu (1,8%/quý)', detail: 'Tăng thu nhập thụ động ít biến động.', cost: 15_000_000, impactChips: ['Trái phiếu +15M'] },
        { id: 'ev_rate_foodmart', label: `Mua ${fShares} cp FOODMART (−${shortM(fCost)} · 0% phí)`, detail: 'Bán lẻ thiết yếu giữ biên lợi nhuận ổn định.', cost: fCost, impactChips: [`+${fShares} FOODMART`, '0% phí'] },
        { id: 'skip', label: 'Giữ nguyên cấu trúc vốn', detail: 'Không thay đổi phân bổ.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }
  if (rollRand < 0.72) {
    const vShares = estLotsShares(20_000_000, state.prices.VNB, 100)
    const vCost = vShares * state.prices.VNB
    const gChi = Math.max(1, Math.floor(20_000_000 / state.prices.GOLD))
    const gCost = gChi * state.prices.GOLD
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Khối Ngoại Cơ Cấu Danh Mục Cuối Phiên',
      description: 'Áp lực bán ròng ngắn hạn từ ETF ngoại làm giá nhiều mã trụ rung lắc trong phiên.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_foreign_vnb', label: `Mua gom ${vShares} cp VNB 0% phí (−${shortM(vCost)})`, detail: 'Tích lũy ngân hàng P/E ~9x, ROE 18% lúc giá chiết khấu.', cost: vCost, impactChips: [`+${vShares} VNB`, '0% phí'] },
        { id: 'buy_20m_gold', label: `Phòng vệ ${gChi} chỉ Vàng SJC (−${shortM(gCost)})`, detail: 'Cân bằng rủi ro biến động tỷ giá.', cost: gCost, impactChips: [`+${gChi} chỉ GOLD`, '0% phí'] },
        { id: 'skip', label: 'Đứng ngoài quan sát thanh khoản', detail: 'Giữ nguyên tiền mặt.', impactChips: ['Giữ tiền mặt'] },
      ]),
    }
  }
  if (rollRand < 0.86) {
    const tShares = estLotsShares(24_000_000, state.prices.TECHNOVA, 100) || 100
    const tCost = tShares * state.prices.TECHNOVA
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Diễn Đàn Định Giá Nhóm Công Nghệ',
      description: 'Giới phân tích tập trung vào sự khác biệt giữa tăng trưởng lợi nhuận thực (ROE) và kỳ vọng P/E.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_tech_clue', label: 'Tải bộ dữ liệu P/E & ROE ngành Tech (−2M)', detail: 'Lưu nguyên tắc đối chiếu P/E vs ROE vào Nhật ký.', cost: 2_000_000, impactChips: ['Lưu phân tích'] },
        { id: 'ev_tech_buy', label: `Giải ngân ${tShares} cp TECHNOVA (−${shortM(tCost)} · 0% phí)`, detail: 'ROE 22% và D/E thấp (0,4x).', cost: tCost, impactChips: [`+${tShares} TECHNOVA`, '0% phí'] },
        { id: 'skip', label: 'Tham dự phần thảo luận mở', detail: 'Không tốn chi phí.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }

  const heldLand = state.holdings.find(h => h.ticker === 'LANDCO' && h.shares > 0)
  const gChi = Math.max(1, Math.floor(15_000_000 / state.prices.GOLD))
  const gCost = gChi * state.prices.GOLD
  const landNet = heldLand ? computeSellProceeds('LANDCO', heldLand.shares, state.prices.LANDCO, true).netProceeds : 0
  return {
    id,
    tileId,
    kind: 'event',
    title: 'Kiểm Soát Tín Dụng & Trái Phiếu Doanh Nghiệp',
    description: 'Ngân hàng Nhà nước siết chuẩn an toàn vốn với doanh nghiệp có hệ số D/E cao và dòng tiền OCF âm.',
    facts: buildStocksFacts(state),
    choices: enrichChoices(state, [
      ...(heldLand
        ? [{
            id: 'ev_re_exit',
            label: `Cơ cấu giảm tỷ trọng · Bán hết LANDCO (+${shortM(landNet)} · 0% phí)`,
            detail: `Thoát ${heldLand.shares.toLocaleString('vi-VN')} cp LANDCO (đã tính thuế bán 0,1%).`,
            gain: landNet,
            impactChips: ['Thoát LANDCO', 'Thuế 0,1%'],
          }]
        : [{
            id: 'ev_div',
            label: 'Nhận phân bổ cổ tức nhóm tài chính ổn định (+5.7M)',
            detail: 'Cổ tức sau thuế 5% từ các mã doanh nghiệp ít đòn bẩy.',
            gain: 5_700_000,
            impactChips: ['+5.7M mặt'],
          }]),
      { id: 'ev_re_gold', label: `Mua ${gChi} chỉ Vàng SJC phòng thủ (−${shortM(gCost)})`, detail: 'Tăng tỷ trọng tài sản trú ẩn.', cost: gCost, impactChips: [`+${gChi} chỉ GOLD`, '0% phí'] },
      { id: 'skip', label: 'Theo dõi thêm', detail: 'Không thay đổi vị thế.', impactChips: ['Giữ nguyên'] },
    ]),
  }
}

function gradeJournalEntry(
  journal: QuarterlyJournalEntry[],
  round: number,
  prevVnx: number,
  newVnx: number,
): { updatedJournal: QuarterlyJournalEntry[]; review?: QuarterlyJournalEntry } {
  const idx = journal.findIndex(j => j.targetRound === round)
  if (idx < 0) return { updatedJournal: journal }
  const target = journal[idx]!
  const deltaPct = prevVnx > 0 ? Number((((newVnx - prevVnx) / prevVnx) * 100).toFixed(1)) : 0

  const verdict: QuarterlyJournalEntry['verdict'] =
    target.stance === 'offensive'
      ? deltaPct >= 5
        ? 'aligned'
        : deltaPct < 0
          ? 'missed'
          : 'neutral'
      : target.stance === 'defensive'
        ? deltaPct <= 0
          ? 'aligned'
          : deltaPct >= 7
            ? 'missed'
            : 'neutral'
        : deltaPct >= -4 && deltaPct <= 11
          ? 'aligned'
          : 'neutral'

  const reviewed: QuarterlyJournalEntry = {
    ...target,
    nextRoundVnxDeltaPct: deltaPct,
    verdict,
  }
  const updatedJournal = journal.map((item, i) => (i === idx ? reviewed : item))
  return { updatedJournal, review: reviewed }
}

function settleCompletedRound(state: StocksRunState, nextPos: number, dice: number, startRng: number): StocksRunState {
  const script = STOCK_ROUND_SCRIPTS[clamp(state.round - 1, 0, STOCK_ROUND_SCRIPTS.length - 1)]
  const prevVnx = state.vnxHistory[state.vnxHistory.length - 1] ?? state.vnxIndex
  let nextRng = startRng
  const prevPrices = { ...state.prices }
  const nextPrices = { ...state.prices }

  for (const ticker of Object.keys(nextPrices) as StockTicker[]) {
    if (ticker === 'SOLARX' && state.round < 2) continue
    const [rNoise, rngStep] = random(nextRng)
    nextRng = rngStep
    const noisePct = (rNoise - 0.5) * 3
    const totalPct = script.returnsPct[ticker] + noisePct
    const minFloor = ticker === 'GOLD' ? 4_000_000 : 4_000
    nextPrices[ticker] = Math.max(minFloor, Math.round(prevPrices[ticker] * (1 + totalPct / 100)))
  }

  let nextCash = state.cash
  let nextSavings = state.savings
  let nextBondFund = state.bondFund
  let nextDebt = state.debt
  let nextMarginDebt = state.marginDebt
  let nextMarginCallsCount = state.marginCallsCount
  const obligationsPaid = state.pendingObligations ?? 0
  const triggeredOrders: string[] = []
  const marginCallMessages: string[] = []
  let remainingHoldings: StockHolding[] = []

  // Bước 1: Kiểm tra khớp Lệnh Điều Kiện (Cắt lỗ / Chốt lời tùy chỉnh mốc)
  for (const holding of state.holdings) {
    if (holding.shares <= 0) continue
    const prevP = prevPrices[holding.ticker]
    const newP = nextPrices[holding.ticker]
    const stepDropPct = prevP > 0 ? ((newP - prevP) / prevP) * 100 : 0

    if (holding.stopLossPct !== null) {
      const sl = holding.stopLossPct
      if (newP <= holding.avgCost * (1 - sl / 100) || stepDropPct <= -sl) {
        const execPrice = Math.max(newP, Math.round(prevP * (1 - sl / 100)))
        const { netProceeds } = computeSellProceeds(holding.ticker, holding.shares, execPrice, false)
        nextCash += netProceeds
        triggeredOrders.push(`Cắt lỗ (−${sl}%) ${holding.ticker} ở ${fmtAssetPrice(holding.ticker, execPrice)} (+${vnd(netProceeds)})`)
        continue
      }
    }

    if (holding.takeProfitPct !== null) {
      const tp = holding.takeProfitPct
      if (newP >= holding.avgCost * (1 + tp / 100)) {
        const { netProceeds } = computeSellProceeds(holding.ticker, holding.shares, newP, false)
        nextCash += netProceeds
        triggeredOrders.push(`Chốt lời (+${tp}%) ${holding.ticker} ở ${fmtAssetPrice(holding.ticker, newP)} (+${vnd(netProceeds)})`)
        continue
      }
    }

    remainingHoldings.push(holding)
  }

  // Bước 2: Tính cổ tức quý (trừ thuế TNCN 5%), lãi tiết kiệm, trái phiếu, lãi Margin & nợ cũ
  let dividendGross = 0
  for (const h of remainingHoldings) {
    const def = STOCK_ASSET_BY_TICKER[h.ticker]
    if (def.dividendBps > 0) {
      dividendGross += Math.round(h.shares * nextPrices[h.ticker] * (def.dividendBps / 10_000 / 4))
    }
  }
  const dividendTaxPaid = Math.round(dividendGross * STOCKS_RATES.dividendTaxPct)
  const dividendIncome = dividendGross - dividendTaxPaid
  const savingsInterest = Math.round(nextSavings * STOCKS_RATES.savingsQuarterlyRate)
  const bondFundIncome = Math.round(nextBondFund * STOCKS_RATES.bondFundQuarterlyRate)
  const marginInterestPaid = Math.round(nextMarginDebt * STOCKS_RATES.marginQuarterlyRate)
  const debtInterestPaid = Math.round(nextDebt * STOCKS_RATES.legacyDebtQuarterlyRate)

  nextCash += dividendIncome + savingsInterest + bondFundIncome - debtInterestPaid - obligationsPaid

  // Lãi Margin trừ từ tiền mặt nếu đủ; phần thiếu hụt nhập gốc Margin (giống thực tế công ty chứng khoán)
  if (marginInterestPaid > 0) {
    if (nextCash >= marginInterestPaid) {
      nextCash -= marginInterestPaid
    } else {
      const unpaidMarginInt = marginInterestPaid - Math.max(0, nextCash)
      nextCash = Math.max(0, nextCash)
      nextMarginDebt += unpaidMarginInt
    }
  }

  // Bù thiếu hụt tiền mặt nếu chi vượt quá thu (Quỹ tiết kiệm -> Quỹ trái phiếu -> Nợ quá hạn)
  if (nextCash < 0 && nextSavings > 0) {
    const draw = Math.min(nextSavings, -nextCash)
    nextSavings -= draw
    nextCash += draw
  }
  if (nextCash < 0 && nextBondFund > 0) {
    const draw = Math.min(nextBondFund, -nextCash)
    nextBondFund -= draw
    nextCash += draw
  }
  if (nextCash < 0) {
    const shortfall = -nextCash
    nextCash = 0
    nextDebt += shortfall
  }

  // Bước 3: Kiểm tra Call Margin tự động (nếu nợ Margin > 0 và tỷ lệ ký quỹ < 35%)
  if (nextMarginDebt > 0) {
    const eligibleVal = remainingHoldings.reduce(
      (sum, h) => (h.ticker === 'GOLD' ? sum : sum + h.shares * nextPrices[h.ticker]),
      0,
    )
    const ratio = eligibleVal > 0 ? (eligibleVal - nextMarginDebt) / eligibleVal : 0

    if (ratio < STOCKS_RATES.marginCallRatio) {
      nextMarginCallsCount += 1
      // Sắp xếp bán giải chấp theo lô chẵn các mã cổ phiếu có giá trị lớn nhất để đưa LTV về <= 50%
      const sortedEligible = remainingHoldings
        .filter(h => h.ticker !== 'GOLD' && h.shares > 0)
        .sort((a, b) => b.shares * nextPrices[b.ticker] - a.shares * nextPrices[a.ticker])

      for (const target of sortedEligible) {
        const curEligible = remainingHoldings.reduce(
          (sum, h) => (h.ticker === 'GOLD' ? sum : sum + h.shares * nextPrices[h.ticker]),
          0,
        )
        const maxSafeDebt = Math.floor(curEligible * STOCKS_RATES.marginSafeTargetLtv)
        if (nextMarginDebt <= maxSafeDebt && curEligible > 0) break

        const def = STOCK_ASSET_BY_TICKER[target.ticker]
        const liveP = nextPrices[target.ticker]
        const curShares = target.shares
        const excessDebt = Math.max(0, nextMarginDebt - maxSafeDebt)
        // Bán từng lô cần thiết để hạ nợ Margin về ngưỡng an toàn (giải ngân thêm vào cash nếu dư)
        const netPerLot = computeSellProceeds(target.ticker, def.lotSize, liveP, false).netProceeds
        const lotsHeld = Math.floor(curShares / def.lotSize)
        const needLots = netPerLot > 0 ? Math.min(lotsHeld, Math.ceil(excessDebt / (netPerLot * (1 - STOCKS_RATES.marginSafeTargetLtv)) + 1e-9)) : lotsHeld
        const sellShares = Math.max(def.lotSize, Math.min(curShares, needLots * def.lotSize))
        const { netProceeds } = computeSellProceeds(target.ticker, sellShares, liveP, false)

        const payToMargin = Math.min(nextMarginDebt, netProceeds)
        nextMarginDebt -= payToMargin
        nextCash += netProceeds - payToMargin

        const leftShares = curShares - sellShares
        remainingHoldings = leftShares > 0
          ? remainingHoldings.map(h => (h.ticker === target.ticker ? { ...h, shares: leftShares } : h))
          : remainingHoldings.filter(h => h.ticker !== target.ticker)

        marginCallMessages.push(
          `Call Margin: Giải chấp ${sellShares.toLocaleString('vi-VN')} cp ${target.ticker} trả −${vnd(payToMargin)} nợ ký quỹ.`,
        )
      }
    }
  }

  // Bước 4: Đối chiếu nhận định Nhật Ký Quý trước (nếu có)
  const { updatedJournal, review: journalReview } = gradeJournalEntry(
    state.journal,
    state.round,
    prevVnx,
    script.vnxIndex,
  )

  const nextStateSnapshot: StocksRunState = {
    ...state,
    rng: nextRng,
    position: nextPos,
    lastDice: dice,
    turnsInRound: state.turnsInRound + 1,
    cash: nextCash,
    savings: nextSavings,
    bondFund: nextBondFund,
    debt: nextDebt,
    marginDebt: nextMarginDebt,
    marginCallsCount: nextMarginCallsCount,
    pendingObligations: 0,
    vnxIndex: script.vnxIndex,
    fearGreed: script.fearGreed,
    vnxHistory: [...state.vnxHistory, script.vnxIndex],
    prices: nextPrices,
    prevPrices,
    holdings: remainingHoldings,
    journal: updatedJournal,
  }

  const netWorthAfter = computeStocksNetWorth(nextStateSnapshot)
  const holdingsCount = remainingHoldings.filter(h => h.shares > 0).length
  const isBankrupt = netWorthAfter <= 0
  const advisorNote = marginCallMessages.length > 0
    ? `Đã kích hoạt Call Margin giải chấp vị thế vì tỷ lệ ký quỹ < 35%. Hãy hạ đòn bẩy và đa dạng hóa ít nhất 3 tài sản.`
    : triggeredOrders.length > 0
      ? `Lệnh điều kiện đã tự động khớp (${triggeredOrders.length} lệnh, đã trừ thuế 0,1%).`
      : holdingsCount < STOCKS_WIN_GOALS.minDistinctAssets
        ? `Hiện mới nắm ${holdingsCount}/3 tài sản cần thiết — phân bổ thêm VN30ETF, cổ tức hoặc Vàng SJC.`
        : `Tài sản ròng đạt ${vnd(netWorthAfter)} qua ${holdingsCount} tài sản. Đã sẵn sàng sang Quý mới!`

  const report: RoundMarketReport = {
    round: state.round,
    phaseLabel: script.label,
    vnxIndex: script.vnxIndex,
    fearGreed: script.fearGreed,
    dividendGross,
    dividendTaxPaid,
    dividendIncome,
    savingsInterest,
    bondFundIncome,
    marginInterestPaid,
    debtInterestPaid,
    obligationsPaid,
    triggeredOrders,
    marginCallMessages,
    journalReview,
    netWorthAfter,
    holdingsCount,
    advisorNote,
  }

  const after: StocksRunState = {
    ...nextStateSnapshot,
    phase: 'round_report',
    outcome: isBankrupt ? 'bankrupt' : state.outcome,
    pendingEncounter: null,
    lastRoundReport: report,
    reports: [...state.reports, report],
    feed: addFeed(
      state,
      `Qua Xuất Phát · Chốt ${script.label}: TS ròng ${shortM(netWorthAfter)}${marginCallMessages.length > 0 ? ' · Bị Call Margin!' : ''}.`,
    ),
  }

  return appendLedger(state, after, {
    tileName: 'Xuất Phát',
    kind: 'round_close',
    title: `Chốt Sổ Quý ${state.round}`,
    decision: `TS ròng ${shortM(netWorthAfter)} · ${holdingsCount} mã`,
    note: `Cổ tức ròng +${shortM(dividendIncome)} (thuế 5%) · Trái phiếu/TK +${shortM(savingsInterest + bondFundIncome)}${marginInterestPaid > 0 ? ` · Lãi Margin −${shortM(marginInterestPaid)}` : ''}${obligationsPaid > 0 ? ` · Hoãn trả −${shortM(obligationsPaid)}` : ''}.`,
  })
}

export function reduceStocksRun(state: StocksRunState, action: StocksAction): StocksRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
    case 'select_strategy': {
      if (state.phase !== 'setup') return state
      const spec = STOCKS_STRATEGIES.find(s => s.id === action.strategyId)
      if (!spec) return state

      let next: StocksRunState = {
        ...state,
        phase: 'rolling',
      }
      let summaryNote = 'Giữ trọn 100% tiền mặt để mua bán trực tiếp tại từng ô trên bàn cờ.'

      if (action.strategyId === 'defensive') {
        next = applyBuyAsset(next, 'VN30ETF', 25_000_000, true)
        next = applyBuyAsset(next, 'POWERGRID', 20_000_000, true)
        if (next.cash >= next.prices.GOLD * 2) {
          next = applyBuyLots(next, 'GOLD', 2, true)
        } else if (next.cash >= next.prices.GOLD) {
          next = applyBuyLots(next, 'GOLD', 1, true)
        }
        summaryNote = `Phân bổ sẵn ${next.holdings.filter(h => h.shares > 0).length} nhóm tài sản phòng thủ (0% phí), giữ ${shortM(next.cash)} tiền mặt.`
      } else if (action.strategyId === 'balanced') {
        next = applyBuyAsset(next, 'VN30ETF', 25_000_000, true)
        next = applyBuyAsset(next, 'VNB', 20_000_000, true)
        if (next.cash >= 15_000_000) {
          next = {
            ...next,
            cash: next.cash - 15_000_000,
            bondFund: next.bondFund + 15_000_000,
          }
        }
        summaryNote = `Phân bổ cân bằng VN30ETF, VNB & Quỹ Trái Phiếu ${shortM(next.bondFund)}, giữ ${shortM(next.cash)} tiền mặt.`
      }

      const spent = state.cash - next.cash
      const withFeed: StocksRunState = {
        ...next,
        feed: addFeed(state, `Khai phiên (${spec.name}): ${summaryNote}`),
      }
      return appendLedger(state, withFeed, {
        tileName: 'Khai Phiên',
        kind: 'setup',
        title: spec.name,
        decision: spent > 0 ? `Phân bổ ${shortM(spent)}` : '100% Tiền mặt',
        note: summaryNote,
      })
    }

    case 'roll_dice': {
      if (state.phase !== 'rolling') return state
      const [r1, rng1] = random(state.rng)
      const [r2, rng2] = random(rng1)
      const dice = 1 + Math.floor(r1 * 6)
      const rawPos = state.position + dice
      const nextPos = rawPos % STOCK_TILES.length
      const passedStart = rawPos >= STOCK_TILES.length

      if (passedStart) {
        return settleCompletedRound(state, nextPos, dice, rng2)
      }

      const tile = STOCK_TILES[nextPos] ?? STOCK_TILES[0]
      const encounter = buildTileEncounter(state, nextPos, r2)
      return {
        ...state,
        rng: rng2,
        position: nextPos,
        lastDice: dice,
        turnsInRound: state.turnsInRound + 1,
        phase: 'encounter',
        pendingEncounter: encounter,
        feed: addFeed(state, `Tung được ${dice} → Ghé "${tile.shortName}" (Quý ${state.round}/6).`),
      }
    }

    case 'resolve_encounter': {
      if (state.phase !== 'encounter' || !state.pendingEncounter) return state
      const enc = state.pendingEncounter
      const tileName = STOCK_TILES[enc.tileId]?.shortName ?? 'Sàn'
      const curObl = state.pendingObligations ?? 0
      const base: StocksRunState = {
        ...state,
        pendingObligations: curObl,
        ledger: state.ledger ?? [],
        pendingEncounter: null,
        phase: 'rolling',
      }

      const finishEncounter = (after: StocksRunState, note: string, decisionOverride?: string): StocksRunState =>
        appendLedger(state, after, {
          tileName,
          kind: 'encounter',
          title: enc.title,
          decision: decisionOverride ?? enc.choices.find(c => c.id === action.choiceId)?.label ?? action.choiceId,
          note,
        })

      if (action.choiceId === 'custom_buy' && (enc.kind === 'stock' || enc.kind === 'gold') && enc.ticker) {
        const cleanLots = Math.floor(action.lots ?? 0)
        if (cleanLots < 1) return state
        const bought = applyBuyLots(base, enc.ticker, cleanLots, true)
        if (bought === base) return state
        const def = STOCK_ASSET_BY_TICKER[enc.ticker]
        const shares = cleanLots * def.lotSize
        const spent = base.cash - bought.cash
        return finishEncounter(
          bought,
          `Khớp 0% phí tại ô với giá ${fmtAssetPrice(enc.ticker, state.prices[enc.ticker])}.`,
          `Mua ${shares.toLocaleString('vi-VN')} ${def.unitLabel} ${enc.ticker} (−${shortM(spent)})`,
        )
      }

      if (action.choiceId === 'custom_sell' && (enc.kind === 'stock' || enc.kind === 'gold') && enc.ticker) {
        const cleanLots = Math.floor(action.lots ?? 0)
        if (cleanLots < 1) return state
        const def = STOCK_ASSET_BY_TICKER[enc.ticker]
        const shares = cleanLots * def.lotSize
        const sold = applySellShares(base, enc.ticker, shares, true)
        if (sold === base) return state
        const proceeds = sold.cash - base.cash
        return finishEncounter(
          sold,
          `Khớp bán tại ô (${enc.ticker === 'GOLD' ? 'spread 1,5%' : '0% phí + thuế 0,1%'}).`,
          `Bán ${shares.toLocaleString('vi-VN')} ${def.unitLabel} ${enc.ticker} (+${shortM(proceeds)})`,
        )
      }

      if (action.choiceId === 'custom_exchange_buy' && (enc.kind === 'exchange' || enc.kind === 'ipo')) {
        const allowed: StockTicker[] = enc.kind === 'exchange'
          ? ['VN30ETF', 'POWERGRID', 'GOLD']
          : state.round === 2 && state.ipoAvailable && !state.ipoSubscribed
            ? ['SOLARX', 'VN30ETF']
            : ['VN30ETF']
        const targetTicker = action.ticker
        if (!targetTicker || !allowed.includes(targetTicker)) return state
        const cleanLots = Math.floor(action.lots ?? 0)
        if (cleanLots < 1) return state
        const bought = applyBuyLots(base, targetTicker, cleanLots, true)
        if (bought === base) return state
        const afterIpo = targetTicker === 'SOLARX' ? { ...bought, ipoSubscribed: true } : bought
        const def = STOCK_ASSET_BY_TICKER[targetTicker]
        const shares = cleanLots * def.lotSize
        const spent = base.cash - afterIpo.cash
        return finishEncounter(
          afterIpo,
          targetTicker === 'SOLARX'
            ? 'Đăng ký thành công IPO SOLARX theo lô 100 cp, 0% phí.'
            : `Khớp 0% phí tại quầy giá ${fmtAssetPrice(targetTicker, state.prices[targetTicker])}.`,
          `Mua ${shares.toLocaleString('vi-VN')} ${def.unitLabel} ${targetTicker} (−${shortM(spent)})`,
        )
      }

      const foundChoice = enc.choices.find(c => c.id === action.choiceId)
      const isCustomMarginBorrow = enc.kind === 'bank' && action.choiceId === 'bank_borrow_margin'
      if (!foundChoice && !isCustomMarginBorrow) return state

      const choice: (typeof enc.choices)[number] = foundChoice ?? {
        id: 'bank_borrow_margin',
        label: 'Vay Margin tại Ngân hàng',
        detail: 'Tăng sức mua ký quỹ trên tài sản cổ phiếu.',
      }
      const effectiveChoiceId = choice.id
      const defaultLabel = choice.label
      const defaultDetail = choice.detail
      const customAmt =
        typeof action.amountVnd === 'number' && Number.isFinite(action.amountVnd) && action.amountVnd > 0
          ? Math.round(action.amountVnd)
          : null

      const finishChoice = (after: StocksRunState, note: string, labelOverride = defaultLabel): StocksRunState =>
        finishEncounter(after, note, labelOverride)

      switch (effectiveChoiceId) {
        case 'buy_25m':
        case 'buy_45m': {
          if (!enc.ticker) return finishChoice(base, defaultDetail)
          const bought = applyBuyAsset(base, enc.ticker, choice?.cost ?? 25_000_000, true)
          return finishChoice(bought, bought.cash === base.cash ? 'Không đủ tiền mặt khớp lô.' : `Khớp 0% phí ${enc.ticker}.`)
        }
        case 'sell_all': {
          if (!enc.ticker) return finishChoice(base, defaultDetail)
          const sold = applySellAsset(base, enc.ticker, 1, true)
          return finishChoice(sold, `Bán toàn bộ ${enc.ticker} tại ô (đã tính thuế/spread).`)
        }
        case 'enable_sl_12': {
          if (!enc.ticker) return finishChoice(base, defaultDetail)
          const existingHolding = base.holdings.find(h => h.ticker === enc.ticker && h.shares > 0)
          if (!existingHolding || existingHolding.stopLossPct !== null || countActiveOrders(base) >= STOCKS_WIN_GOALS.maxConditionalOrders) {
            return state
          }
          const updatedHoldings = base.holdings.map(h =>
            h.ticker === enc.ticker
              ? { ...h, stopLossPct: 12 as StopLossPct, stopLossActive: true }
              : h,
          )
          return finishChoice(
            {
              ...base,
              holdings: updatedHoldings,
              feed: addFeed(base, `Bật Cắt lỗ tự động −12% cho ${enc.ticker} ngay tại ô.`),
            },
            `Đã cài đặt Cắt lỗ −12% bảo vệ vị thế ${enc.ticker}.`,
          )
        }
        case 'ipo_30m':
        case 'ipo_15m': {
          const bought = applyBuyAsset(base, 'SOLARX', choice?.cost ?? 14_000_000, true)
          if (bought.cash === base.cash) return state
          return finishChoice({ ...bought, ipoSubscribed: true }, 'Đăng ký thành công IPO SOLARX theo lô 100 cp, 0% phí.')
        }
        case 'opp_bonus':
          return finishEncounter(
            { ...base, cash: base.cash + 5_000_000, feed: addFeed(base, 'Nhận hoàn phí giao dịch +5.000.000 VND.') },
            'Cộng trực tiếp hoàn phí vào tiền mặt.',
          )
        case 'opp_reinvest_etf': {
          const etfPrice = base.prices.VN30ETF
          const shares = estLotsShares(20_000_000, etfPrice, 100) || 100
          const cost = shares * etfPrice
          if (base.cash + 5_000_000 < cost) return state
          const withBonus = { ...base, cash: base.cash + 5_000_000 }
          const bought = applyBuyLots(withBonus, 'VN30ETF', shares / 100, true)
          return finishEncounter(bought, `Nhận +5M & mua ${shares} ccq VN30ETF 0% phí.`)
        }
        case 'ex_etf':
        case 'news_buy_etf': {
          const bought = applyBuyAsset(base, 'VN30ETF', choice.cost ?? 25_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Khớp lệnh lô 100 ccq VN30ETF 0% phí.')
        }
        case 'ex_powergrid':
        case 'news_buy_powergrid': {
          const bought = applyBuyAsset(base, 'POWERGRID', choice.cost ?? 25_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Khớp lệnh 0% phí POWERGRID (cổ tức 6%/năm).')
        }
        case 'ex_gold':
        case 'buy_20m_gold':
        case 'ev_re_gold': {
          const bought = applyBuyAsset(base, 'GOLD', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua Vàng SJC theo chỉ trú ẩn.')
        }
        case 'news_buy_vnb':
        case 'ev_foreign_vnb': {
          const bought = applyBuyAsset(base, 'VNB', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua 0% phí Ngân Hàng VNB (cổ tức 4,5%/năm).')
        }
        case 'news_buy_foodmart':
        case 'ev_rate_foodmart': {
          const bought = applyBuyAsset(base, 'FOODMART', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua 0% phí FoodMart phòng thủ.')
        }
        case 'news_buy_technova':
        case 'ev_tech_buy': {
          const bought = applyBuyAsset(base, 'TECHNOVA', choice.cost ?? 24_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua 0% phí TECHNOVA.')
        }
        case 'buy_25m_bytevn': {
          const bought = applyBuyAsset(base, 'BYTEVN', choice.cost ?? 15_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Giải ngân theo sóng BYTEVN (nhớ tự kiểm tra P/E & Cắt lỗ).')
        }
        case 'save_clue': {
          const focusTicker: StockTicker = enc.tileId === 4 ? 'LANDCO' : 'BYTEVN'
          const clueText = enc.tileId === 4
            ? 'Ghi chú LANDCO: OCF âm nhiều quý và D/E cao — rủi ro mất thanh khoản.'
            : 'Ghi chú BYTEVN: P/E > 36x trong khi ROE chỉ ~3% — giá đang rất đắt.'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          return finishEncounter(
            { ...base, cash: base.cash + 2_000_000, clues: nextClues, feed: addFeed(base, `Lưu phân tích ${focusTicker} (+2M hoàn phí).`) },
            `Đã lưu phân tích ${focusTicker} & hoàn phí +2M.`,
          )
        }
        case 'clue_buy_gold': {
          const gChi = Math.max(1, Math.floor(19_000_000 / base.prices.GOLD))
          const goldCost = gChi * base.prices.GOLD
          if (base.cash + 2_000_000 < goldCost) return state
          const clueText = enc.tileId === 4
            ? 'Ghi chú LANDCO: OCF âm nhiều quý và D/E cao.'
            : 'Ghi chú BYTEVN: P/E cao bất thường so với ROE.'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          const withBonus = { ...base, cash: base.cash + 2_000_000, clues: nextClues }
          const bought = applyBuyLots(withBonus, 'GOLD', gChi, true)
          return finishEncounter(bought, `Lưu ghi chú phân tích & mua ${gChi} chỉ Vàng SJC phòng thủ.`)
        }
        case 'clue_exit_trap': {
          const trapTicker: StockTicker = enc.tileId === 4 ? 'LANDCO' : 'BYTEVN'
          const clueText = enc.tileId === 4
            ? 'Ghi chú LANDCO: OCF âm và D/E cao — đã chủ động cơ cấu thoát.'
            : 'Ghi chú BYTEVN: P/E cao so với ROE — đã chủ động chốt/thoát.'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          const withBonus = { ...base, cash: base.cash + 2_000_000, clues: nextClues }
          const sold = applySellAsset(withBonus, trapTicker, 1, true)
          return finishEncounter(sold, `Lưu ghi chú & bán hết ${trapTicker} (0% phí MG).`)
        }
        case 'ignore_hype': {
          const clue = 'Nguyên tắc tự đặt: Không mua cổ phiếu chỉ vì tin đồn FOMO; kiểm tra P/E & ROE trước.'
          return finishEncounter(
            { ...base, clues: state.clues.includes(clue) ? state.clues : [...state.clues, clue], feed: addFeed(base, clue) },
            'Giữ kỷ luật đọc chỉ số cơ bản.',
          )
        }
        case 'ev_tech_clue': {
          const fee = choice.cost ?? 2_000_000
          if (base.cash < fee) return state
          const clue = 'So sánh Tech: Chọn mã có ROE > 18%, D/E < 1 và P/E hợp lý thay vì chạy theo P/E quá cao.'
          const nextClues = state.clues.includes(clue) ? state.clues : [...state.clues, clue]
          return finishEncounter(
            { ...base, cash: base.cash - fee, clues: nextClues, feed: addFeed(base, 'Lưu bộ dữ liệu P/E & ROE ngành Tech (−2M).') },
            'Mua dữ liệu phân tích định giá (−2M).',
          )
        }
        case 'news_research_bonus': {
          const clue = 'Tiêu chí BCTC: Ưu tiên OCF dương, ROE > 14% và cổ tức tiền mặt thật.'
          const nextClues = state.clues.includes(clue) ? state.clues : [...state.clues, clue]
          return finishEncounter(
            { ...base, cash: base.cash + 3_000_000, clues: nextClues, feed: addFeed(base, 'Ghi chú tiêu chí lọc BCTC (+3M hoàn phí).') },
            'Hoàn tất lọc BCTC & nhận +3M.',
          )
        }
        case 'bank_save': {
          const requested = customAmt ?? choice?.cost ?? 15_000_000
          const amt = Math.min(base.cash, requested)
          if (amt <= 0) return state
          const label = customAmt !== null ? `Gửi Tiết kiệm ${vnd(amt)}` : defaultLabel
          return finishChoice(
            { ...base, cash: base.cash - amt, savings: base.savings + amt, feed: addFeed(base, `Gửi ${vnd(amt)} vào Tiết kiệm (1,25%/quý).`) },
            `Tiết kiệm đạt ${vnd(base.savings + amt)}.`,
            label,
          )
        }
        case 'bank_withdraw_savings': {
          const requested = customAmt ?? base.savings
          const amt = Math.min(base.savings, requested)
          if (amt <= 0) return state
          const isFull = amt >= base.savings
          const label = customAmt !== null ? `Rút Tiết kiệm ${vnd(amt)}` : defaultLabel
          return finishChoice(
            {
              ...base,
              savings: base.savings - amt,
              cash: base.cash + amt,
              feed: addFeed(base, `${isFull ? 'Rút toàn bộ' : 'Rút'} ${vnd(amt)} từ Tiết kiệm về tiền mặt.`),
            },
            isFull
              ? `Đã rút ${vnd(amt)} về tiền mặt giao dịch.`
              : `Đã rút ${vnd(amt)} về tiền mặt (Tiết kiệm còn ${vnd(base.savings - amt)}).`,
            label,
          )
        }
        case 'bank_borrow_margin': {
          const limit = computeMarginLimit(base)
          const room = Math.max(0, limit - base.marginDebt)
          const amt = customAmt !== null ? Math.min(customAmt, room) : Math.min(10_000_000, room)
          if (amt <= 0 || (customAmt === null && amt < 10_000_000)) return state
          const label = customAmt !== null ? `Vay Margin +${vnd(amt)}` : defaultLabel
          return finishChoice(
            {
              ...base,
              cash: base.cash + amt,
              marginDebt: base.marginDebt + amt,
              feed: addFeed(base, `Vay Margin +${vnd(amt)} tại Ngân hàng (lãi 3%/quý).`),
            },
            `Dư nợ Margin: ${vnd(base.marginDebt + amt)} / Trần ${vnd(limit)}.`,
            label,
          )
        }
        case 'bank_bond':
        case 'news_save_cash':
        case 'ev_rate_save': {
          const requested = customAmt ?? choice?.cost ?? 15_000_000
          const amt = Math.min(base.cash, requested)
          if (amt <= 0) return state
          const label = customAmt !== null ? `Mua Quỹ Trái Phiếu ${vnd(amt)}` : defaultLabel
          return finishChoice(
            { ...base, cash: base.cash - amt, bondFund: base.bondFund + amt, feed: addFeed(base, `Mua ${vnd(amt)} Quỹ Trái Phiếu (1,8%/quý).`) },
            `Quỹ Trái Phiếu đạt ${vnd(base.bondFund + amt)}.`,
            label,
          )
        }
        case 'bank_repay_margin': {
          const requested = customAmt ?? choice?.cost ?? 15_000_000
          const amt = Math.min(base.cash, base.marginDebt, requested)
          if (amt <= 0) return state
          const label = customAmt !== null ? `Trả nợ Margin −${vnd(amt)}` : defaultLabel
          return finishChoice(
            { ...base, cash: base.cash - amt, marginDebt: base.marginDebt - amt, feed: addFeed(base, `Trả bớt nợ Margin −${vnd(amt)}.`) },
            `Dư nợ Margin còn ${vnd(base.marginDebt - amt)}.`,
            label,
          )
        }
        case 'bank_repay': {
          const requested = customAmt ?? choice?.cost ?? 15_000_000
          const amt = Math.min(base.cash, base.debt, requested)
          if (amt <= 0) return state
          const label = customAmt !== null ? `Trả nợ cũ −${vnd(amt)}` : defaultLabel
          return finishChoice(
            { ...base, cash: base.cash - amt, debt: base.debt - amt, feed: addFeed(base, `Trả nợ cũ −${vnd(amt)}.`) },
            `Dư nợ cũ còn ${vnd(base.debt - amt)}.`,
            label,
          )
        }
        case 'bank_clear_obl': {
          const amt = Math.min(base.cash, base.pendingObligations)
          if (amt <= 0) return state
          return finishEncounter(
            { ...base, cash: base.cash - amt, pendingObligations: base.pendingObligations - amt, feed: addFeed(base, `Tất toán sớm nghĩa vụ −${vnd(amt)}.`) },
            'Xóa sạch khoản hoãn trả trước khi chốt quý.',
          )
        }
        case 'ev_div': {
          const netDiv = choice.gain ?? 5_700_000
          return finishEncounter(
            { ...base, cash: base.cash + netDiv, feed: addFeed(base, `Nhận cổ tức đặc biệt +${vnd(netDiv)} (đã trừ thuế 5%).`) },
            'Cổ tức đặc biệt cộng thẳng vào tiền mặt.',
          )
        }
        case 'ev_reinvest_power': {
          const pShares = estLotsShares(18_000_000, base.prices.POWERGRID, 100) || 100
          const cost = pShares * base.prices.POWERGRID
          if (base.cash + 5_700_000 < cost) return state
          const withDiv = { ...base, cash: base.cash + 5_700_000 }
          const bought = applyBuyLots(withDiv, 'POWERGRID', pShares / 100, true)
          return finishEncounter(bought, `Tái đầu tư cổ tức vào ${pShares} cp POWERGRID 0% phí.`)
        }
        case 'ev_re_exit': {
          const sold = applySellAsset(base, 'LANDCO', 1, true)
          return finishEncounter(sold, 'Bán thoát toàn bộ LANDCO 0% phí MG (thuế 0,1%).')
        }
        case 'ev_fee': {
          const fee = choice.cost ?? 3_000_000
          if (base.cash >= fee) {
            return finishEncounter(
              { ...base, cash: base.cash - fee, feed: addFeed(base, 'Trả phí lưu ký VSDC −3.000.000 VND.') },
              'Hoàn tất phí lưu ký trong quý.',
            )
          }
          const shortfall = fee - base.cash
          return finishEncounter(
            { ...base, cash: 0, debt: base.debt + shortfall, feed: addFeed(base, 'Ghi nợ tạm phí lưu ký VSDC.') },
            'Thiếu tiền mặt trả phí, ghi tạm vào dư nợ.',
          )
        }
        case 'ev_fee_defer': {
          const obl = choice.obligation ?? 3_600_000
          return finishEncounter(
            { ...base, pendingObligations: base.pendingObligations + obl, feed: addFeed(base, `Hoãn phí lưu ký ${shortM(obl)} về Xuất Phát.`) },
            `Nghĩa vụ hoãn trả tại Xuất Phát: ${vnd(base.pendingObligations + obl)}.`,
          )
        }
        case 'skip':
        default:
          return finishEncounter(
            { ...base, feed: addFeed(base, `Tiếp tục trên sàn tại "${tileName}".`) },
            'Giữ nguyên tiền mặt và danh mục.',
          )
      }
    }

    case 'buy_lots': {
      if (state.phase !== 'rolling' || action.lots <= 0) return state
      const bought = applyBuyLots(state, action.ticker, action.lots, Boolean(action.feeFree))
      if (bought === state) return state
      const spent = state.cash - bought.cash
      return appendLedger(state, bought, {
        tileName: 'Bảng Điện',
        kind: 'trade',
        title: `Mua ${action.ticker}`,
        decision: `${action.lots} ${action.ticker === 'GOLD' ? 'chỉ' : 'lô'} (−${shortM(spent)})`,
        note: `Giá ${fmtAssetPrice(action.ticker, state.prices[action.ticker])} · Danh mục ${bought.holdings.filter(h => h.shares > 0).length} mã.`,
      })
    }

    case 'buy_asset': {
      if (state.phase !== 'rolling') return state
      const bought = applyBuyAsset(state, action.ticker, action.amountVnd, Boolean(action.feeFree))
      if (bought === state) return state
      return appendLedger(state, bought, {
        tileName: 'Bảng Điện',
        kind: 'trade',
        title: `Mua ${action.ticker}`,
        decision: `Chi ${shortM(state.cash - bought.cash)}${action.feeFree || action.ticker === 'GOLD' ? '' : ' (phí 0,15%)'}`,
        note: `Giá ${fmtAssetPrice(action.ticker, state.prices[action.ticker])} · Danh mục ${bought.holdings.filter(h => h.shares > 0).length} mã.`,
      })
    }

    case 'sell_asset': {
      if (state.phase !== 'rolling') return state
      const sold = applySellAsset(state, action.ticker, action.shareRatio, Boolean(action.feeFree))
      if (sold === state) return state
      return appendLedger(state, sold, {
        tileName: 'Danh Mục',
        kind: 'trade',
        title: `Bán ${action.ticker}`,
        decision: `Bán ${action.shareRatio === 1 ? '100%' : '50%'} (+${shortM(sold.cash - state.cash)})`,
        note: `Giá ${fmtAssetPrice(action.ticker, state.prices[action.ticker])} · Tiền mặt ${shortM(sold.cash)}.`,
      })
    }

    case 'subscribe_ipo': {
      if (state.phase !== 'rolling' || !state.ipoAvailable || state.ipoSubscribed) return state
      const bought = applyBuyAsset(state, 'SOLARX', action.amountVnd, true)
      if (bought.cash === state.cash) return state
      const after = { ...bought, ipoSubscribed: true }
      return appendLedger(state, after, {
        tileName: 'IPO Quý 2',
        kind: 'trade',
        title: 'Đăng Ký IPO SOLARX',
        decision: `Mua ${shortM(state.cash - after.cash)} (0% phí)`,
        note: 'Giá IPO 20.000đ/cp · Lô 100 cp.',
      })
    }

    case 'set_order_threshold': {
      if (state.phase !== 'rolling') return state
      const holding = state.holdings.find(h => h.ticker === action.ticker && h.shares > 0)
      if (!holding) return state

      const isSl = action.orderType === 'stop_loss'
      const curPct = isSl ? holding.stopLossPct : holding.takeProfitPct
      if (curPct === action.pct) return state

      const turningOn = curPct === null && action.pct !== null
      if (turningOn && countActiveOrders(state) >= STOCKS_WIN_GOALS.maxConditionalOrders) return state

      const orderLabel = action.pct === null
        ? `Tắt ${isSl ? 'Cắt lỗ' : 'Chốt lời'}`
        : `${isSl ? 'Cắt lỗ −' : 'Chốt lời +'}${action.pct}%`

      const after: StocksRunState = {
        ...state,
        holdings: state.holdings.map(h => {
          if (h.ticker !== action.ticker) return h
          if (isSl) {
            const pct = action.pct as StopLossPct | null
            return { ...h, stopLossPct: pct, stopLossActive: pct !== null }
          }
          const pct = action.pct as TakeProfitPct | null
          return { ...h, takeProfitPct: pct, takeProfitActive: pct !== null }
        }),
        feed: addFeed(state, `Cập nhật ${orderLabel} cho ${action.ticker}.`),
      }
      return appendLedger(state, after, {
        tileName: 'Lệnh Chờ',
        kind: 'order',
        title: `Lệnh ${action.ticker}`,
        decision: orderLabel,
        note: `Đang bật ${countActiveOrders(after)}/${STOCKS_WIN_GOALS.maxConditionalOrders} lệnh chờ.`,
      })
    }

    case 'toggle_order': {
      const holding = state.holdings.find(h => h.ticker === action.ticker && h.shares > 0)
      if (!holding) return state
      const currentlyOn = action.orderType === 'stop_loss' ? holding.stopLossPct !== null : holding.takeProfitPct !== null
      const nextPct = currentlyOn ? null : action.orderType === 'stop_loss' ? 12 : 25
      return reduceStocksRun(state, {
        type: 'set_order_threshold',
        ticker: action.ticker,
        orderType: action.orderType,
        pct: nextPct,
      })
    }

    case 'deposit_savings': {
      const amt = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        savings: state.savings + amt,
        feed: addFeed(state, `Gửi ${vnd(amt)} vào Tiết kiệm (1,25%/quý).`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Gửi Tiết Kiệm',
        decision: `+${shortM(amt)} (1,25%/quý)`,
        note: `Tiết kiệm đạt ${vnd(after.savings)}.`,
      })
    }

    case 'withdraw_savings': {
      const amt = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        savings: state.savings - amt,
        cash: state.cash + amt,
        feed: addFeed(state, `Rút ${vnd(amt)} từ Tiết kiệm về tiền mặt.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Rút Tiết Kiệm',
        decision: `+${shortM(amt)} tiền mặt`,
        note: `Tiết kiệm còn ${vnd(after.savings)}.`,
      })
    }

    case 'deposit_bond_fund': {
      const amt = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        bondFund: state.bondFund + amt,
        feed: addFeed(state, `Mua ${vnd(amt)} Quỹ Trái Phiếu (1,8%/quý).`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Mua Quỹ Trái Phiếu',
        decision: `+${shortM(amt)} (1,8%/quý)`,
        note: `Quỹ Trái Phiếu: ${vnd(after.bondFund)}.`,
      })
    }

    case 'withdraw_bond_fund': {
      const amt = Math.min(state.bondFund, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        bondFund: state.bondFund - amt,
        cash: state.cash + amt,
        feed: addFeed(state, `Rút ${vnd(amt)} Quỹ Trái Phiếu về tiền mặt.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Rút Quỹ Trái Phiếu',
        decision: `+${shortM(amt)} tiền mặt`,
        note: `Quỹ Trái Phiếu còn ${vnd(after.bondFund)}.`,
      })
    }

    case 'borrow_margin': {
      const req = Math.max(0, Math.round(action.amount))
      const limit = computeMarginLimit(state)
      const room = Math.max(0, limit - state.marginDebt)
      const amt = Math.min(req, room)
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash + amt,
        marginDebt: state.marginDebt + amt,
        feed: addFeed(state, `Vay Ký Quỹ Margin +${vnd(amt)} (lãi 3%/quý · Call Margin < 35%).`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Vay Ký Quỹ Margin',
        decision: `Vay +${shortM(amt)} (3%/quý)`,
        note: `Dư nợ Margin: ${vnd(after.marginDebt)} / Trần ${vnd(limit)}.`,
      })
    }

    case 'repay_margin': {
      const amt = Math.min(state.cash, state.marginDebt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        marginDebt: state.marginDebt - amt,
        feed: addFeed(state, `Trả nợ Margin −${vnd(amt)}.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Trả Nợ Margin',
        decision: `Trả ${shortM(amt)}`,
        note: `Dư nợ Margin còn: ${vnd(after.marginDebt)}.`,
      })
    }

    case 'repay_debt': {
      const amt = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        debt: state.debt - amt,
        feed: addFeed(state, `Trả bớt nợ Chương 2 −${vnd(amt)}.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ & Margin',
        kind: 'bank',
        title: 'Trả Nợ Cũ',
        decision: `Trả ${shortM(amt)}`,
        note: `Nợ cũ còn: ${vnd(after.debt)}.`,
      })
    }

    case 'continue_round': {
      if (state.phase !== 'round_report') return state
      if (state.outcome === 'bankrupt' || state.round >= state.totalRounds) {
        const netWorth = computeStocksNetWorth(state)
        const distinctAssets = state.holdings.filter(h => h.shares > 0).length
        const won =
          state.outcome !== 'bankrupt'
          && netWorth >= STOCKS_WIN_GOALS.minNetWorth
          && distinctAssets >= STOCKS_WIN_GOALS.minDistinctAssets

        const stars: 0 | 1 | 2 | 3 = !won
          ? 0
          : netWorth >= 190_000_000 && state.debt === 0 && state.marginDebt === 0 && state.marginCallsCount === 0
            ? 3
            : netWorth >= 175_000_000 || distinctAssets >= 4
              ? 2
              : 1

        const rankTitle = state.outcome === 'bankrupt'
          ? 'Cháy Tài Khoản Call Margin'
          : !won
            ? 'Chưa Đạt Mốc 165M & ≥ 3 Nhóm Tài Sản'
            : stars === 3
              ? 'Nhà Đầu Tư Chuẩn Mực 2026'
              : stars === 2
                ? 'Nhà Đầu Tư Kỷ Luật'
                : 'Vượt Chu Kỳ Thị Trường'

        return {
          ...state,
          phase: 'finished',
          outcome: state.outcome === 'bankrupt' ? 'bankrupt' : won ? 'won' : 'failed',
          stars,
          rankTitle,
          feed: addFeed(state, won ? `Hoàn thành Chương 3 (${rankTitle} · ${stars}★)!` : 'Kết thúc 6 Quý Sàn Chứng Khoán.'),
        }
      }

      const nextRound = state.round + 1
      const nextScript = STOCK_ROUND_SCRIPTS[nextRound - 1] ?? STOCK_ROUND_SCRIPTS[0]
      const stance: MarketStance = action.nextStance ?? 'balanced'
      const journalNote = (action.journalNote ?? '').trim()
      const newEntry: QuarterlyJournalEntry = {
        targetRound: nextRound,
        committedAfterRound: state.round,
        stance,
        note: journalNote || `Chiến lược Quý ${nextRound}: ${stance === 'offensive' ? 'Tấn công' : stance === 'defensive' ? 'Phòng thủ' : 'Cân bằng'}`,
        vnxAtCommit: state.vnxIndex,
      }

      return {
        ...state,
        round: nextRound,
        turnsInRound: 0,
        phase: 'rolling',
        ipoAvailable: nextRound === 2,
        fearGreed: nextScript.fearGreed,
        journal: [newEntry, ...state.journal],
        feed: addFeed(state, `Mở ${nextScript.label}: ${nextScript.headline}`),
      }
    }

    default:
      return state
  }
}

export function getStocksCoachBrief(state: StocksRunState) {
  return analyzeStocksState(
    state,
    computeStocksNetWorth(state),
    countActiveOrders(state),
    computeMarginRatio(state),
    getTickerFundamentals,
  )
}

export function isStocksRunState(value: unknown): value is StocksRunState {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<StocksRunState>
  return candidate.schemaVersion === 2
    && candidate.chapterId === 'chapter-3'
    && typeof candidate.seed === 'string'
    && typeof candidate.marginDebt === 'number'
    && typeof candidate.bondFund === 'number'
    && Array.isArray(candidate.journal)
    && Number.isInteger(candidate.round)
    && candidate.round! >= 1
    && candidate.round! <= 6
    && Number.isInteger(candidate.position)
    && candidate.position! >= 0
    && candidate.position! < STOCK_TILES.length
    && Array.isArray(candidate.holdings)
    && Number.isSafeInteger(candidate.cash)
}
