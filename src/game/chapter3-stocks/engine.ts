import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeStocksState } from './coach.ts'
import { STOCK_ASSET_BY_TICKER, STOCK_ASSETS, STOCK_ROUND_SCRIPTS, STOCK_TILES, STOCKS_WIN_GOALS } from './data.ts'
import type {
  RoundMarketReport,
  StockEncounter,
  StockEncounterChoice,
  StockEncounterFact,
  StockHolding,
  StocksAction,
  StocksLedgerEntry,
  StocksRunState,
  StockTicker,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}
const estShares = (budgetVnd: number, price: number) => (price > 0 ? Math.floor(budgetVnd / price) : 0)

function buildInitialPrices(): Record<StockTicker, number> {
  return Object.fromEntries(STOCK_ASSETS.map(a => [a.ticker, a.initialPrice])) as Record<StockTicker, number>
}

export function computePortfolioValue(state: Pick<StocksRunState, 'holdings' | 'prices'>): number {
  return state.holdings.reduce((sum, h) => sum + h.shares * (state.prices[h.ticker] ?? 0), 0)
}

export function computeStocksNetWorth(state: Pick<StocksRunState, 'cash' | 'savings' | 'debt' | 'holdings' | 'prices'>): number {
  return state.cash + state.savings + computePortfolioValue(state) - state.debt
}

export function countActiveOrders(state: Pick<StocksRunState, 'holdings'>): number {
  return state.holdings.reduce((sum, h) => sum + (h.stopLossActive ? 1 : 0) + (h.takeProfitActive ? 1 : 0), 0)
}

export function getAssetValuationLabel(state: Pick<StocksRunState, 'round' | 'prices'>, ticker: StockTicker): 'Rẻ' | 'Hợp lý' | 'Đắt' {
  if (ticker === 'BYTEVN' && state.round <= 3) return 'Đắt'
  if (ticker === 'LANDCO' && state.round <= 4) return 'Đắt'
  const def = STOCK_ASSET_BY_TICKER[ticker]
  const ratio = state.prices[ticker] / def.initialPrice
  if (ratio <= 0.92) return 'Rẻ'
  if (ratio >= 1.32) return 'Đắt'
  return def.valuationLabel
}

function addFeed(state: Pick<StocksRunState, 'feed'>, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 14)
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
    debtAfter: after.debt,
    netWorthAfter: computeStocksNetWorth(after) - obl,
    obligationAfter: obl,
    note: meta.note,
  }
  return {
    ...after,
    ledger: [entry, ...prevLedger].slice(0, 40),
  }
}

function buildStocksFacts(state: StocksRunState, extra: StockEncounterFact[] = []): StockEncounterFact[] {
  const netWorth = computeStocksNetWorth(state) - (state.pendingObligations ?? 0)
  const distinct = state.holdings.filter(h => h.shares > 0).length
  const pendingObl = state.pendingObligations ?? 0
  const base: StockEncounterFact[] = [
    {
      label: 'Tiền mặt giao dịch',
      value: shortM(state.cash),
      tone: state.cash < 5_000_000 ? 'negative' : 'positive',
    },
    {
      label: 'Tài sản ròng · Mã',
      value: `${shortM(netWorth)} · ${distinct}/3 mã`,
      tone: distinct >= 3 ? 'positive' : 'neutral',
    },
    pendingObl > 0
      ? {
          label: 'Nghĩa vụ chốt kỳ',
          value: `−${shortM(pendingObl)}`,
          tone: 'negative',
        }
      : {
          label: 'VNX · Tâm lý F&G',
          value: `${state.vnxIndex} · F&G ${state.fearGreed}`,
          tone: state.fearGreed >= 78 ? 'negative' : 'neutral',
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
      chips.push(`Chốt kỳ −${shortM(curObl + ch.obligation)}`)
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
  const r1 = STOCK_ROUND_SCRIPTS[0]

  return {
    schemaVersion: 1,
    chapterId: 'chapter-3',
    seed: internalSeed,
    rng: hashSeed(internalSeed),
    round: 1,
    totalRounds: STOCKS_WIN_GOALS.totalRounds,
    turnsInRound: 0,
    phase: 'rolling',
    position: 0,
    lastDice: null,
    startingCash,
    initialDebt,
    cash: startingCash,
    savings: 0,
    debt: initialDebt,
    pendingObligations: 0,
    vnxIndex: r1.vnxIndex,
    fearGreed: r1.fearGreed,
    vnxHistory: [r1.vnxIndex],
    prices: { ...initialPrices },
    prevPrices: { ...initialPrices },
    holdings: [],
    ipoAvailable: false,
    ipoSubscribed: false,
    clues: [],
    pendingEncounter: null,
    lastRoundReport: null,
    reports: [],
    feed: ['Khai phiên Kỳ 1/6 · Sàn Chứng Khoán! Đi hết 1 vòng bàn cờ (qua Xuất Phát) để chốt kỳ.'],
    ledger: [],
    outcome: null,
    stars: 0,
    rankTitle: '',
  }
}

function applyBuyAsset(state: StocksRunState, ticker: StockTicker, amountVnd: number, feeFree = false): StocksRunState {
  if (amountVnd <= 0 || state.cash <= 0) return state
  if (ticker === 'SOLARX' && !state.ipoAvailable && state.round < 2) return state
  const price = state.prices[ticker]
  if (!price || price <= 0) return state

  const feeRate = feeFree ? 0 : 0.0025
  const budget = Math.min(amountVnd, state.cash)
  let shares = Math.floor(budget / (price * (1 + feeRate)))
  while (shares > 0 && shares * price + Math.round(shares * price * feeRate) > state.cash) {
    shares -= 1
  }
  if (shares <= 0) return state

  const gross = shares * price
  const fee = Math.round(gross * feeRate)
  const totalSpend = gross + fee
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
        { ticker, shares, avgCost: price, stopLossActive: false, takeProfitActive: false },
      ]

  return {
    ...state,
    cash: state.cash - totalSpend,
    holdings: nextHoldings,
    feed: addFeed(state, `Mua ${shares.toLocaleString('vi-VN')} ${ticker} (${(price / 1000).toFixed(1)}k${feeFree ? ', 0% phí' : ''}).`),
  }
}

function applySellAsset(state: StocksRunState, ticker: StockTicker, shareRatio: 0.5 | 1, feeFree = false): StocksRunState {
  const existing = state.holdings.find(h => h.ticker === ticker && h.shares > 0)
  if (!existing) return state
  const price = state.prices[ticker]
  const sellShares = shareRatio === 1 ? existing.shares : Math.max(1, Math.floor(existing.shares * shareRatio))
  const gross = sellShares * price
  const fee = feeFree ? 0 : Math.round(gross * 0.0025)
  const netProceeds = Math.max(0, gross - fee)
  const remaining = existing.shares - sellShares
  const nextHoldings = remaining > 0
    ? state.holdings.map(h => (h.ticker === ticker ? { ...h, shares: remaining } : h))
    : state.holdings.filter(h => h.ticker !== ticker)

  return {
    ...state,
    cash: state.cash + netProceeds,
    holdings: nextHoldings,
    feed: addFeed(state, `Bán ${sellShares.toLocaleString('vi-VN')} ${ticker} thu +${netProceeds.toLocaleString('vi-VN')} VND.`),
  }
}

function buildTileEncounter(state: StocksRunState, tileId: number, rollRand: number): StockEncounter {
  const tile = STOCK_TILES[tileId] ?? STOCK_TILES[0]
  const id = `stk-r${state.round}-t${tileId}-${state.turnsInRound}`

  if ((tile.kind === 'stock' || tile.kind === 'gold') && tile.ticker) {
    const asset = STOCK_ASSET_BY_TICKER[tile.ticker]
    const livePrice = state.prices[tile.ticker]
    const valuation = getAssetValuationLabel(state, tile.ticker)
    const held = state.holdings.find(h => h.ticker === tile.ticker && h.shares > 0)
    const heldVal = held ? held.shares * livePrice : 0
    const shares25 = estShares(25_000_000, livePrice)
    const shares45 = estShares(45_000_000, livePrice)
    const div25 = Math.round(shares25 * livePrice * (asset.dividendBps / 10_000))
    const choices: StockEncounterChoice[] = [
      {
        id: 'buy_25m',
        label: `Mua 25M ${tile.ticker} (~${shares25.toLocaleString('vi-VN')} cp · 0% phí)`,
        detail: `Giá ${(livePrice / 1000).toFixed(1)}k · Định giá: ${valuation}.`,
        cost: 25_000_000,
        impactChips: [
          `+${shares25.toLocaleString('vi-VN')} cp`,
          'Miễn 0% phí',
          ...(div25 > 0 ? [`Cổ tức ~+${shortM(div25)}/kỳ`] : []),
        ],
      },
      {
        id: 'buy_45m',
        label: `Mua 45M ${tile.ticker} (~${shares45.toLocaleString('vi-VN')} cp · 0% phí)`,
        detail: `${asset.sectorLabel} · Cổ tức ${(asset.dividendBps / 100).toFixed(1)}%/năm.`,
        cost: 45_000_000,
        impactChips: [`+${shares45.toLocaleString('vi-VN')} cp`, 'Miễn 0% phí'],
      },
    ]
    if (held) {
      choices.push({
        id: 'sell_all',
        label: `Bán hết ${tile.ticker} (+${shortM(heldVal)} · 0% phí)`,
        detail: `Đang nắm ${held.shares.toLocaleString('vi-VN')} đơn vị.`,
        gain: heldVal,
        impactChips: [`Bán ${held.shares.toLocaleString('vi-VN')} cp`, '0% phí'],
      })
    }
    choices.push({ id: 'skip', label: 'Quan sát thêm, không giao dịch', detail: 'Giữ nguyên tiền mặt.', impactChips: ['Giữ nguyên danh mục'] })
    return {
      id,
      tileId,
      kind: tile.kind,
      ticker: tile.ticker,
      title: `${asset.name} (${tile.ticker})`,
      description: `${asset.note}`,
      facts: buildStocksFacts(state, [
        { label: `Giá ${tile.ticker} · Định giá`, value: `${(livePrice / 1000).toFixed(1)}k · ${valuation}`, tone: valuation === 'Rẻ' ? 'positive' : valuation === 'Đắt' ? 'negative' : 'neutral' },
        { label: 'Đang nắm · Cổ tức', value: `${held ? held.shares.toLocaleString('vi-VN') : 0} cp · ${(asset.dividendBps / 100).toFixed(1)}%`, tone: held ? 'positive' : 'neutral' },
      ]),
      choices: enrichChoices(state, choices),
    }
  }

  if (tile.kind === 'ipo') {
    if (state.round === 2 && state.ipoAvailable && !state.ipoSubscribed) {
      const s30 = estShares(30_000_000, state.prices.SOLARX)
      const s15 = estShares(15_000_000, state.prices.SOLARX)
      return {
        id,
        tileId,
        kind: 'ipo',
        ticker: 'SOLARX',
        title: 'Mở Bán IPO · SolarX (Năng Lượng Xanh)',
        description: 'SOLARX chào sàn ở giá 20k (định giá Rẻ). Doanh nghiệp sạch, cổ tức đều và tăng trưởng tốt.',
        facts: buildStocksFacts(state, [
          { label: 'Giá IPO SOLARX', value: '20.0k (Ưu đãi 0% phí)', tone: 'positive' },
        ]),
        choices: enrichChoices(state, [
          { id: 'ipo_30m', label: `Đăng ký mua 30M SOLARX (+${s30.toLocaleString('vi-VN')} cp)`, detail: 'Ưu đãi IPO miễn phí giao dịch.', cost: 30_000_000, impactChips: [`+${s30} cp SOLARX`, '0% phí'] },
          { id: 'ipo_15m', label: `Đăng ký nhẹ 15M SOLARX (+${s15.toLocaleString('vi-VN')} cp)`, detail: 'Thử nghiệm một phần vốn.', cost: 15_000_000, impactChips: [`+${s15} cp SOLARX`, '0% phí'] },
          { id: 'skip', label: 'Bỏ qua đợt IPO này', detail: 'Chờ cơ hội ở Sàn GD.', impactChips: ['Giữ tiền mặt'] },
        ]),
      }
    }
    const gShares = estShares(20_000_000, state.prices.GOLD)
    return {
      id,
      tileId,
      kind: 'ipo',
      title: 'Cơ Hội Cổ Đông · Thưởng & Tái Đầu Tư 0%',
      description: 'Nhận thưởng cổ đông +5.000.000 VND hoặc ghép ngay vào mua Vàng SJC phòng thủ 0% phí.',
      facts: buildStocksFacts(state, [
        { label: 'Giá Vàng SJC hiện tại', value: `${(state.prices.GOLD / 1000).toFixed(1)}k`, tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'opp_bonus', label: 'Nhận thưởng cổ đông +5M tiền mặt', detail: 'Cộng trực tiếp vào tiền mặt giao dịch ngay.', gain: 5_000_000, impactChips: ['+5M tiền mặt'] },
        { id: 'opp_reinvest_gold', label: `Nhận +5M & Mua 20M Vàng SJC (+${gShares} đơn vị)`, detail: 'Bù thêm 15M tiền mặt để sở hữu 20M GOLD 0% phí.', cost: 15_000_000, impactChips: [`+${gShares} GOLD`, '+5M ưu đãi'] },
        { id: 'skip', label: 'Đi tiếp trên sàn', detail: 'Quay lại tung xúc xắc.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }

  if (tile.kind === 'exchange') {
    const sTech = estShares(30_000_000, state.prices.TECHNOVA)
    const sPower = estShares(30_000_000, state.prices.POWERGRID)
    const sGold = estShares(30_000_000, state.prices.GOLD)
    return {
      id,
      tileId,
      kind: 'exchange',
      title: 'Sàn Giao Dịch Tổng Hợp · Lệnh 0% Phí',
      description: 'Chọn nhanh 1 cổ phiếu trụ cột hoặc Vàng SJC ngay tại quầy trung tâm với 0% phí.',
      facts: buildStocksFacts(state, [
        { label: 'Tech / Power / Gold', value: `${(state.prices.TECHNOVA / 1000).toFixed(0)}k / ${(state.prices.POWERGRID / 1000).toFixed(0)}k / ${(state.prices.GOLD / 1000).toFixed(0)}k`, tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'ex_technova', label: `Mua 30M TECHNOVA (+${sTech.toLocaleString('vi-VN')} cp)`, detail: `Giá ${(state.prices.TECHNOVA / 1000).toFixed(1)}k · Tăng trưởng mạnh (nên bật Cắt Lỗ trước Kỳ 6).`, cost: 30_000_000, impactChips: [`+${sTech} cp`, '0% phí'] },
        { id: 'ex_powergrid', label: `Mua 30M POWERGRID (+${sPower.toLocaleString('vi-VN')} cp)`, detail: `Giá ${(state.prices.POWERGRID / 1000).toFixed(1)}k · Cổ tức 6%/năm, giữ giá tốt.`, cost: 30_000_000, impactChips: [`+${sPower} cp`, 'Cổ tức 6%'] },
        { id: 'ex_gold', label: `Mua 30M Vàng SJC GOLD (+${sGold.toLocaleString('vi-VN')} đv)`, detail: `Giá ${(state.prices.GOLD / 1000).toFixed(1)}k · Trú ẩn ngược chiều lúc sập.`, cost: 30_000_000, impactChips: [`+${sGold} GOLD`, '0% phí'] },
        { id: 'skip', label: 'Chỉ xem bảng giá, đi tiếp', detail: 'Có thể tự mua trong Túi đồ.', impactChips: ['Giữ tiền mặt'] },
      ]),
    }
  }

  if (tile.kind === 'report') {
    const trapTicker: StockTicker = tileId === 4 ? 'LANDCO' : 'BYTEVN'
    const heldTrap = state.holdings.find(h => h.ticker === trapTicker && h.shares > 0)
    const clueMsg = tileId === 4
      ? 'Báo cáo LANDCO lộ dấu hiệu bất thường: lợi nhuận tăng nhưng dòng tiền kinh doanh (CFO) âm sâu!'
      : 'Cục Giám Sát cảnh báo BYTEVN: P/E quá đắt và khối lượng tăng dị thường không có tin thật!'
    const gShares = estShares(20_000_000, state.prices.GOLD)
    const rawReportChoices: StockEncounterChoice[] = [
      { id: 'save_clue', label: 'Lưu cảnh báo & Nhận +2M hoàn phí nghiên cứu', detail: 'Ghi chú trực tiếp vào Nhật ký cảnh báo của bạn.', gain: 2_000_000, impactChips: ['+2M tiền mặt', 'Lưu manh mối'] },
      { id: 'clue_buy_gold', label: `Lưu cảnh báo (+2M) & Chuyển 20M vào Vàng SJC`, detail: `Dùng tin phân tích để phòng thủ sớm (+${gShares} GOLD, chi ròng −18M).`, cost: 18_000_000, impactChips: [`+${gShares} GOLD`, 'Lưu manh mối'] },
    ]
    if (heldTrap) {
      const exitProceeds = heldTrap.shares * state.prices[trapTicker]
      rawReportChoices.push({
        id: 'clue_exit_trap',
        label: `Lưu cảnh báo (+2M) & Thoát hết ${trapTicker} (0% phí)`,
        detail: `Bán sạch ${heldTrap.shares.toLocaleString('vi-VN')} ${trapTicker} thu +${shortM(exitProceeds)} trước khi sập.`,
        gain: exitProceeds + 2_000_000,
        impactChips: [`Thoát ${trapTicker}`, '0% phí'],
      })
    }
    return {
      id,
      tileId,
      kind: tile.kind,
      title: tile.name,
      description: `Phát hiện thông tin quan trọng: "${clueMsg}"`,
      facts: buildStocksFacts(state, [
        { label: `Cảnh báo mã ${trapTicker}`, value: heldTrap ? `Đang giữ ${heldTrap.shares} cp!` : 'Chưa nắm giữ (An toàn)', tone: heldTrap ? 'negative' : 'positive' },
      ]),
      choices: enrichChoices(state, rawReportChoices),
    }
  }

  if (tile.kind === 'bank') {
    const curObl = state.pendingObligations ?? 0
    const choices: StockEncounterChoice[] = [
      { id: 'bank_save', label: 'Gửi Quỹ An Toàn +20M (1%/kỳ)', detail: 'Sinh lãi 1%/kỳ, rút ra bất kỳ lúc nào.', cost: 20_000_000, impactChips: ['Quỹ +20M', '+200k/kỳ'] },
    ]
    if (state.debt > 0) {
      const repayAmt = Math.min(state.debt, 20_000_000)
      choices.push({ id: 'bank_repay', label: `Trả bớt ${shortM(repayAmt)} nợ cũ`, detail: 'Giảm gánh nặng lãi 1,5%/kỳ.', cost: repayAmt, impactChips: [`Nợ −${shortM(repayAmt)}`] })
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
      description: `Tiền mặt: ${vnd(state.cash)} · Quỹ an toàn: ${vnd(state.savings)} · Nợ: ${vnd(state.debt)}.`,
      facts: buildStocksFacts(state, [
        { label: 'Quỹ an toàn (1%/kỳ)', value: shortM(state.savings), tone: 'positive' },
        { label: 'Dư nợ (1,5%/kỳ)', value: shortM(state.debt), tone: state.debt > 0 ? 'negative' : 'neutral' },
      ]),
      choices: enrichChoices(state, choices),
    }
  }

  if (tile.kind === 'news') {
    if (rollRand < 0.22) {
      const vnbShares = estShares(20_000_000, state.prices.VNB)
      const byteShares = estShares(15_000_000, state.prices.BYTEVN)
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Tin Đồn "ByteVN Chắc Chắn x3"',
        description: 'Mạng xã hội râm ran lời mời vào mạnh BYTEVN. Bạn phản ứng thế nào?',
        facts: buildStocksFacts(state, [
          { label: 'Định giá BYTEVN', value: `${(state.prices.BYTEVN / 1000).toFixed(1)}k · ${getAssetValuationLabel(state, 'BYTEVN')}`, tone: 'negative' },
        ]),
        choices: enrichChoices(state, [
          { id: 'ignore_hype', label: 'Bỏ qua tin đồn, lưu cảnh báo vào Nhật ký', detail: 'Tránh bẫy Bơm Xả Kỳ 3.', impactChips: ['An toàn 100%'] },
          { id: 'news_buy_vnb', label: `Đi ngược tin đồn: Mua 20M VNB (+${vnbShares} cp · 0% phí)`, detail: 'Chọn ngân hàng nền tảng vững, cổ tức 4%.', cost: 20_000_000, impactChips: [`+${vnbShares} VNB`, '0% phí'] },
          { id: 'buy_25m_bytevn', label: `Thử theo sóng 15M BYTEVN (+${byteShares} cp)`, detail: 'Cảnh báo: rủi ro sập sâu −46% ở Kỳ 3!', cost: 15_000_000, impactChips: [`+${byteShares} BYTEVN`, 'Rủi ro cao'] },
        ]),
      }
    }
    if (rollRand < 0.44) {
      const gShares = estShares(20_000_000, state.prices.GOLD)
      const fShares = estShares(20_000_000, state.prices.FOODMART)
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Bản Tin Ngành Phòng Thủ & Vàng',
        description: 'Chuyên gia khuyến nghị luôn giữ ít nhất 3 nhóm tài sản và bật Lệnh Cắt Lỗ trước Kỳ 6.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'buy_20m_gold', label: `Mua 20M Vàng SJC (+${gShares} đv · 0% phí)`, detail: 'Tăng lớp giáp phòng thủ ngược chiều thị trường.', cost: 20_000_000, impactChips: [`+${gShares} GOLD`, '0% phí'] },
          { id: 'news_buy_foodmart', label: `Mua 20M FOODMART (+${fShares} cp · 0% phí)`, detail: 'Bán lẻ thiết yếu, giảm cực nhẹ khi bão.', cost: 20_000_000, impactChips: [`+${fShares} FOODMART`, '0% phí'] },
          { id: 'skip', label: 'Ghi nhớ bản tin', detail: 'Quay lại tung xúc xắc.', impactChips: ['Giữ tiền mặt'] },
        ]),
      }
    }
    if (rollRand < 0.66) {
      const pShares = estShares(20_000_000, state.prices.POWERGRID)
      const vShares = estShares(20_000_000, state.prices.VNB)
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Sóng Năng Lượng & Cổ Tức Tiền Mặt',
        description: 'Nhóm tiện ích và ngân hàng chuẩn bị chốt danh sách chia cổ tức tiền mặt cuối kỳ.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'news_buy_powergrid', label: `Mua 20M POWERGRID (+${pShares} cp · Cổ tức 6%)`, detail: 'Cổ tức cao nhất sàn, phòng thủ tốt ở Kỳ 6.', cost: 20_000_000, impactChips: [`+${pShares} POWERGRID`, '0% phí'] },
          { id: 'news_buy_vnb', label: `Mua 20M VNB (+${vShares} cp · Cổ tức 4%)`, detail: 'Bổ sung mã ngân hàng vào danh mục.', cost: 20_000_000, impactChips: [`+${vShares} VNB`, '0% phí'] },
          { id: 'skip', label: 'Theo dõi thêm', detail: 'Không mua mới lúc này.', impactChips: ['Giữ nguyên'] },
        ]),
      }
    }
    if (rollRand < 0.84) {
      const tShares = estShares(20_000_000, state.prices.TECHNOVA)
      return {
        id,
        tileId,
        kind: 'news',
        title: 'Mùa Công Bố Báo Cáo Quý',
        description: 'Doanh nghiệp phần mềm công bố tăng trưởng đơn hàng thật; doanh nghiệp đầu cơ lộ dòng tiền mỏng.',
        facts: buildStocksFacts(state),
        choices: enrichChoices(state, [
          { id: 'news_research_bonus', label: 'Đọc sâu báo cáo & Lưu insight (+3M hoàn phí)', detail: 'Củng cố tiêu chí chọn mã thật, nhận +3M phí phân tích.', gain: 3_000_000, impactChips: ['+3M tiền mặt'] },
          { id: 'news_buy_technova', label: `Giải ngân 20M TECHNOVA (+${tShares} cp · 0% phí)`, detail: 'Tăng trưởng mạnh (nhớ bật Cắt Lỗ trước Kỳ 6).', cost: 20_000_000, impactChips: [`+${tShares} TECHNOVA`, '0% phí'] },
          { id: 'skip', label: 'Đi tiếp trên sàn', detail: 'Giữ tỷ trọng hiện tại.', impactChips: ['Giữ nguyên'] },
        ]),
      }
    }
    const gShares = estShares(20_000_000, state.prices.GOLD)
    return {
      id,
      tileId,
      kind: 'news',
      title: 'Cảnh Báo Tâm Lý Đám Đông FOMO',
      description: 'Dòng tiền nóng đổ vào quá nhanh dễ dẫn tới cú điều chỉnh bất ngờ cuối chu kỳ.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'news_save_cash', label: 'Chốt bớt rủi ro · Gửi 20M Quỹ An Toàn', detail: 'Bảo toàn tiền mặt hưởng lãi 1%/kỳ.', cost: 20_000_000, impactChips: ['Quỹ +20M', 'An toàn'] },
        { id: 'buy_20m_gold', label: `Mua 20M Vàng SJC phòng thủ (+${gShares} đv)`, detail: 'Tài sản trú ẩn khi chứng khoán biến động.', cost: 20_000_000, impactChips: [`+${gShares} GOLD`, '0% phí'] },
        { id: 'skip', label: 'Giữ bình tĩnh quan sát', detail: 'Kiểm tra lại Cắt Lỗ trong Danh Mục.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }

  // Expanded 6 multi-choice market events
  if (rollRand < 0.18) {
    const pShares = estShares(20_000_000, state.prices.POWERGRID)
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Cổ Tức Đặc Biệt & Quyền Tái Đầu Tư',
      description: 'Các doanh nghiệp làm ăn thật chia thưởng cổ tức bất ngờ cho cổ đông.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_div', label: 'Nhận tiền mặt thưởng +6M ngay', detail: 'Cộng trực tiếp +6.000.000 VND vào tiền mặt.', gain: 6_000_000, impactChips: ['+6M tiền mặt'] },
        { id: 'ev_reinvest_power', label: `Nhận +6M & Tái đầu tư 20M POWERGRID (+${pShares} cp)`, detail: 'Dùng +6M thưởng cộng thêm 14M tiền mặt mua POWERGRID 0% phí.', cost: 14_000_000, impactChips: [`+${pShares} POWERGRID`, '0% phí'] },
      ]),
    }
  }
  if (rollRand < 0.36) {
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Phí Lưu Ký & Kiểm Toán Hệ Thống',
      description: 'Sở Giao Dịch thu phí lưu ký & hạ tầng hệ thống định kỳ. Bạn muốn trả ngay hay hoãn về Xuất Phát?',
      facts: buildStocksFacts(state, [
        { label: 'Mức trả ngay / Hoãn', value: '3M ngay vs 3.6M cuối kỳ', tone: 'neutral' },
      ]),
      choices: enrichChoices(state, [
        { id: 'ev_fee', label: 'Hoàn tất phí ngay (−3M)', detail: 'Không phát sinh thêm phụ phí cuối kỳ.', cost: 3_000_000, impactChips: ['Sạch nghĩa vụ'] },
        { id: 'ev_fee_defer', label: 'Hoãn thu về Xuất Phát (0đ + 3.6M)', detail: 'Giữ 3M tiền mặt giao dịch ngay, trả 3.6M khi chốt kỳ.', obligation: 3_600_000, impactChips: ['Giữ +3M mặt'] },
      ]),
    }
  }
  if (rollRand < 0.54) {
    const fShares = estShares(15_000_000, state.prices.FOODMART)
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Tin Đồn Điều Chỉnh Lãi Suất',
      description: 'Thị trường dự báo mặt bằng lãi suất huy động nhích lên nhẹ trong kỳ tới.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_rate_save', label: 'Chuyển 15M sang Quỹ An Toàn (1%/kỳ)', detail: 'Tăng phần tiền phòng thủ hưởng lãi.', cost: 15_000_000, impactChips: ['Quỹ +15M'] },
        { id: 'ev_rate_foodmart', label: `Mua 15M FOODMART phòng thủ (+${fShares} cp · 0% phí)`, detail: 'Cổ phiếu thiết yếu ít nhạy cảm lãi suất.', cost: 15_000_000, impactChips: [`+${fShares} FOODMART`, '0% phí'] },
        { id: 'skip', label: 'Giữ nguyên cấu trúc vốn', detail: 'Không thay đổi phân bổ.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }
  if (rollRand < 0.72) {
    const vShares = estShares(20_000_000, state.prices.VNB)
    const gShares = estShares(20_000_000, state.prices.GOLD)
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Khối Ngoại Bán Ròng Cuối Phiên',
      description: 'Lực bán ngắn hạn tạo nhịp rung lắc nhưng giá các mã đầu ngành chưa đổi nền tảng.',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_foreign_vnb', label: `Mua gom 20M VNB 0% phí (+${vShares} cp)`, detail: 'Tận dụng nhịp rung mua cổ phiếu ngân hàng nền tốt.', cost: 20_000_000, impactChips: [`+${vShares} VNB`, '0% phí'] },
        { id: 'buy_20m_gold', label: `Phòng vệ mua 20M Vàng SJC (+${gShares} đv)`, detail: 'Giảm rung lắc tổng tài sản ròng.', cost: 20_000_000, impactChips: [`+${gShares} GOLD`, '0% phí'] },
        { id: 'skip', label: 'Đứng ngoài quan sát dòng tiền', detail: 'Giữ nguyên tiền mặt.', impactChips: ['Giữ tiền mặt'] },
      ]),
    }
  }
  if (rollRand < 0.86) {
    const tShares = estShares(25_000_000, state.prices.TECHNOVA)
    return {
      id,
      tileId,
      kind: 'event',
      title: 'Hội Thảo Phân Tích Công Nghệ 2026',
      description: 'Các quỹ phân tích chỉ ra sự phân hóa rõ rệt giữa Tech có lợi nhuận thật (TechNova) và mã nhỏ bị thổi (ByteVN).',
      facts: buildStocksFacts(state),
      choices: enrichChoices(state, [
        { id: 'ev_tech_clue', label: 'Mua tài liệu chuyên sâu (−2M)', detail: 'Lưu thêm cảnh báo né cổ phiếu bong bóng vào Nhật ký.', cost: 2_000_000, impactChips: ['Lưu cảnh báo'] },
        { id: 'ev_tech_buy', label: `Giải ngân 25M TECHNOVA (+${tShares} cp · 0% phí)`, detail: 'Chọn doanh nghiệp phần mềm tăng trưởng thật.', cost: 25_000_000, impactChips: [`+${tShares} TECHNOVA`, '0% phí'] },
        { id: 'skip', label: 'Tham dự miễn phí phần tổng quan', detail: 'Không tốn chi phí.', impactChips: ['Giữ nguyên'] },
      ]),
    }
  }
  const heldLand = state.holdings.find(h => h.ticker === 'LANDCO' && h.shares > 0)
  const gShares = estShares(15_000_000, state.prices.GOLD)
  return {
    id,
    tileId,
    kind: 'event',
    title: 'Siết Thanh Khoản Nhóm Bất Động Sản',
    description: 'Ngân hàng kiểm soát chặt tín dụng BĐS, cảnh báo rủi ro dòng tiền âm tại nhóm đầu cơ đất.',
    facts: buildStocksFacts(state),
    choices: enrichChoices(state, [
      ...(heldLand
        ? [{
            id: 'ev_re_exit',
            label: `Cơ cấu thoát hết LANDCO (+${shortM(heldLand.shares * state.prices.LANDCO)} · 0% phí)`,
            detail: `Bán toàn bộ ${heldLand.shares.toLocaleString('vi-VN')} cp LANDCO để tránh rủi ro.`,
            gain: heldLand.shares * state.prices.LANDCO,
            impactChips: ['Thoát LANDCO', '0% phí'],
          }]
        : [{
            id: 'ev_div',
            label: 'Nhận phân bổ cổ tức nhóm an toàn (+6M)',
            detail: 'Tiền mặt bổ sung từ nhóm phòng thủ không dùng đòn bẩy.',
            gain: 6_000_000,
            impactChips: ['+6M tiền mặt'],
          }]),
      { id: 'ev_re_gold', label: `Mua 15M Vàng SJC trú ẩn (+${gShares} đv)`, detail: 'Bảo vệ danh mục trước rủi ro lan truyền.', cost: 15_000_000, impactChips: [`+${gShares} GOLD`, '0% phí'] },
      { id: 'skip', label: 'Theo dõi thêm', detail: 'Không thay đổi vị thế.', impactChips: ['Giữ nguyên'] },
    ]),
  }
}

function settleCompletedRound(state: StocksRunState, nextPos: number, dice: number, startRng: number): StocksRunState {
  const script = STOCK_ROUND_SCRIPTS[clamp(state.round - 1, 0, STOCK_ROUND_SCRIPTS.length - 1)]
  let nextRng = startRng
  const prevPrices = { ...state.prices }
  const nextPrices = { ...state.prices }

  for (const ticker of Object.keys(nextPrices) as StockTicker[]) {
    if (ticker === 'SOLARX' && state.round < 2) continue
    const [rNoise, rngStep] = random(nextRng)
    nextRng = rngStep
    const noisePct = (rNoise - 0.5) * 4
    const totalPct = script.returnsPct[ticker] + noisePct
    nextPrices[ticker] = Math.max(4_000, Math.round(prevPrices[ticker] * (1 + totalPct / 100)))
  }

  let nextCash = state.cash
  let nextSavings = state.savings
  let nextDebt = state.debt
  const obligationsPaid = state.pendingObligations ?? 0
  const triggeredOrders: string[] = []
  const remainingHoldings: StockHolding[] = []

  for (const holding of state.holdings) {
    if (holding.shares <= 0) continue
    const prevP = prevPrices[holding.ticker]
    const newP = nextPrices[holding.ticker]
    const stepDropPct = prevP > 0 ? ((newP - prevP) / prevP) * 100 : 0

    if (holding.stopLossActive && (newP <= holding.avgCost * 0.88 || stepDropPct <= -12)) {
      const execPrice = Math.max(newP, Math.round(prevP * 0.88))
      const proceeds = holding.shares * execPrice
      nextCash += proceeds
      triggeredOrders.push(`Cắt lỗ ${holding.ticker} ở ${(execPrice / 1000).toFixed(1)}k (+${proceeds.toLocaleString('vi-VN')} VND)`)
      continue
    }

    if (holding.takeProfitActive && newP >= holding.avgCost * 1.25) {
      const proceeds = holding.shares * newP
      nextCash += proceeds
      triggeredOrders.push(`Chốt lời ${holding.ticker} ở ${(newP / 1000).toFixed(1)}k (+${proceeds.toLocaleString('vi-VN')} VND)`)
      continue
    }

    remainingHoldings.push(holding)
  }

  let dividendIncome = 0
  for (const h of remainingHoldings) {
    const def = STOCK_ASSET_BY_TICKER[h.ticker]
    if (def.dividendBps > 0) {
      dividendIncome += Math.round(h.shares * nextPrices[h.ticker] * (def.dividendBps / 10_000))
    }
  }
  const savingsInterest = Math.round(nextSavings * 0.01)
  const debtInterest = Math.round(nextDebt * 0.015)
  nextCash += dividendIncome + savingsInterest - debtInterest - obligationsPaid

  if (nextCash < 0 && nextSavings > 0) {
    const draw = Math.min(nextSavings, -nextCash)
    nextSavings -= draw
    nextCash += draw
  }
  if (nextCash < 0) {
    const shortfall = -nextCash
    nextCash = 0
    nextDebt += shortfall
  }

  const nextStateSnapshot: StocksRunState = {
    ...state,
    rng: nextRng,
    position: nextPos,
    lastDice: dice,
    turnsInRound: state.turnsInRound + 1,
    cash: nextCash,
    savings: nextSavings,
    debt: nextDebt,
    pendingObligations: 0,
    vnxIndex: script.vnxIndex,
    fearGreed: script.fearGreed,
    vnxHistory: state.round === 1 ? [script.vnxIndex] : [...state.vnxHistory, script.vnxIndex],
    prices: nextPrices,
    prevPrices,
    holdings: remainingHoldings,
  }

  const netWorthAfter = computeStocksNetWorth(nextStateSnapshot)
  const holdingsCount = remainingHoldings.filter(h => h.shares > 0).length
  const advisorNote = state.round === 5
    ? 'Kết Kỳ 5 (Đỉnh giả)! Nhớ bật Cắt Lỗ (−12%) trên mã tăng nóng và mua thêm Vàng trước Kỳ 6 Black Monday.'
    : triggeredOrders.length > 0
      ? `Lệnh Chờ đã tự động bảo vệ tài khoản (${triggeredOrders.length} lệnh khớp an toàn).`
      : holdingsCount < STOCKS_WIN_GOALS.minDistinctAssets
        ? `Mới nắm ${holdingsCount}/3 mã cần thiết — hãy đa dạng hóa danh mục sang ít nhất 3 mã/nhóm tài sản.`
        : `Tài sản ròng đạt ${netWorthAfter.toLocaleString('vi-VN')} VND qua ${holdingsCount} mã đa dạng.`

  const report: RoundMarketReport = {
    round: state.round,
    phaseLabel: script.label,
    vnxIndex: script.vnxIndex,
    fearGreed: script.fearGreed,
    dividendIncome,
    savingsInterest,
    obligationsPaid,
    triggeredOrders,
    netWorthAfter,
    holdingsCount,
    advisorNote,
  }

  const after: StocksRunState = {
    ...nextStateSnapshot,
    phase: 'round_report',
    pendingEncounter: null,
    lastRoundReport: report,
    reports: [...state.reports, report],
    feed: addFeed(
      state,
      `Qua Xuất Phát · Chốt ${script.label}: TS ròng ${shortM(netWorthAfter)}${obligationsPaid > 0 ? ` · Trả nghĩa vụ −${shortM(obligationsPaid)}` : ''}.`,
    ),
  }

  return appendLedger(state, after, {
    tileName: 'Xuất Phát',
    kind: 'round_close',
    title: `Chốt Sổ Kỳ ${state.round}`,
    decision: `TS ròng ${shortM(netWorthAfter)} · ${holdingsCount} mã`,
    note: `Cổ tức +${shortM(dividendIncome)} · Lãi quỹ +${shortM(savingsInterest)}${obligationsPaid > 0 ? ` · Nghĩa vụ −${shortM(obligationsPaid)}` : ''}.`,
  })
}

export function reduceStocksRun(state: StocksRunState, action: StocksAction): StocksRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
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
        feed: addFeed(state, `Tung được ${dice} → Ghé "${tile.shortName}" (Kỳ ${state.round}/6).`),
      }
    }

    case 'resolve_encounter': {
      if (state.phase !== 'encounter' || !state.pendingEncounter) return state
      const enc = state.pendingEncounter
      const choice = enc.choices.find(c => c.id === action.choiceId)
      if (!choice) return state

      const tileName = STOCK_TILES[enc.tileId]?.shortName ?? 'Sàn'
      const curObl = state.pendingObligations ?? 0
      const base: StocksRunState = {
        ...state,
        pendingObligations: curObl,
        ledger: state.ledger ?? [],
        pendingEncounter: null,
        phase: 'rolling',
      }

      const finishEncounter = (after: StocksRunState, note: string): StocksRunState =>
        appendLedger(state, after, {
          tileName,
          kind: 'encounter',
          title: enc.title,
          decision: choice.label,
          note,
        })

      switch (choice.id) {
        case 'buy_25m':
        case 'buy_45m': {
          if (!enc.ticker) return finishEncounter(base, choice.detail)
          const bought = applyBuyAsset(base, enc.ticker, choice.cost ?? 25_000_000, true)
          return finishEncounter(bought, bought.cash === base.cash ? 'Không đủ tiền mặt khớp lệnh.' : `Khớp 0% phí ${enc.ticker}.`)
        }
        case 'sell_all': {
          if (!enc.ticker) return finishEncounter(base, choice.detail)
          const sold = applySellAsset(base, enc.ticker, 1, true)
          return finishEncounter(sold, `Tất toán 100% ${enc.ticker} tại quầy 0% phí.`)
        }
        case 'ipo_30m':
        case 'ipo_15m': {
          const bought = applyBuyAsset(base, 'SOLARX', choice.cost ?? 15_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter({ ...bought, ipoSubscribed: true }, 'Đăng ký thành công IPO SOLARX 0% phí.')
        }
        case 'opp_bonus':
          return finishEncounter(
            { ...base, cash: base.cash + 5_000_000, feed: addFeed(base, 'Nhận thưởng cổ đông +5.000.000 VND.') },
            'Cộng trực tiếp thưởng cổ đông vào tiền mặt.',
          )
        case 'opp_reinvest_gold': {
          if (base.cash + 5_000_000 < 20_000_000) return state
          const withBonus = { ...base, cash: base.cash + 5_000_000 }
          const bought = applyBuyAsset(withBonus, 'GOLD', 20_000_000, true)
          return finishEncounter(bought, 'Nhận +5M thưởng cổ đông và mua 20M Vàng SJC 0% phí.')
        }
        case 'ex_technova':
        case 'news_buy_technova':
        case 'ev_tech_buy': {
          const bought = applyBuyAsset(base, 'TECHNOVA', choice.cost ?? 30_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Khớp lệnh 0% phí TECHNOVA.')
        }
        case 'ex_powergrid':
        case 'news_buy_powergrid': {
          const bought = applyBuyAsset(base, 'POWERGRID', choice.cost ?? 30_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Khớp lệnh 0% phí POWERGRID (cổ tức 6%).')
        }
        case 'ex_gold':
        case 'buy_20m_gold':
        case 'ev_re_gold': {
          const bought = applyBuyAsset(base, 'GOLD', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua Vàng SJC trú ẩn 0% phí.')
        }
        case 'news_buy_vnb':
        case 'ev_foreign_vnb': {
          const bought = applyBuyAsset(base, 'VNB', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua 0% phí Ngân Hàng VNB (cổ tức 4%).')
        }
        case 'news_buy_foodmart':
        case 'ev_rate_foodmart': {
          const bought = applyBuyAsset(base, 'FOODMART', choice.cost ?? 20_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Mua 0% phí FoodMart phòng thủ.')
        }
        case 'buy_25m_bytevn': {
          const bought = applyBuyAsset(base, 'BYTEVN', choice.cost ?? 15_000_000, true)
          if (bought.cash === base.cash) return state
          return finishEncounter(bought, 'Đã giải ngân vào BYTEVN (cảnh báo rủi ro bơm xả Kỳ 3).')
        }
        case 'save_clue': {
          const clueText = enc.tileId === 4
            ? 'LANDCO: CFO âm nặng, rủi ro sập ở Kỳ 4'
            : 'BYTEVN: P/E quá đắt & bị lái, rủi ro xả ở Kỳ 3'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          return finishEncounter(
            { ...base, cash: base.cash + 2_000_000, clues: nextClues, feed: addFeed(base, `Lưu cảnh báo: ${clueText} (+2M).`) },
            `Đã ghi chú "${clueText}" & hoàn phí +2M.`,
          )
        }
        case 'clue_buy_gold': {
          if (base.cash + 2_000_000 < 20_000_000) return state
          const clueText = enc.tileId === 4
            ? 'LANDCO: CFO âm nặng, rủi ro sập ở Kỳ 4'
            : 'BYTEVN: P/E quá đắt & bị lái, rủi ro xả ở Kỳ 3'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          const withBonus = { ...base, cash: base.cash + 2_000_000, clues: nextClues }
          const bought = applyBuyAsset(withBonus, 'GOLD', 20_000_000, true)
          return finishEncounter(bought, `Lưu cảnh báo ${enc.tileId === 4 ? 'LANDCO' : 'BYTEVN'} & mua 20M Vàng SJC 0% phí.`)
        }
        case 'clue_exit_trap': {
          const trapTicker: StockTicker = enc.tileId === 4 ? 'LANDCO' : 'BYTEVN'
          const clueText = enc.tileId === 4
            ? 'LANDCO: CFO âm nặng, rủi ro sập ở Kỳ 4'
            : 'BYTEVN: P/E quá đắt & bị lái, rủi ro xả ở Kỳ 3'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          const withBonus = { ...base, cash: base.cash + 2_000_000, clues: nextClues }
          const sold = applySellAsset(withBonus, trapTicker, 1, true)
          return finishEncounter(sold, `Lưu cảnh báo & bán thoát sạch ${trapTicker} 0% phí.`)
        }
        case 'ignore_hype': {
          const clue = 'Từ chối lời mời x3 BYTEVN để tránh bẫy Bơm Xả'
          return finishEncounter(
            { ...base, clues: state.clues.includes(clue) ? state.clues : [...state.clues, clue], feed: addFeed(base, clue) },
            'Giữ kỷ luật tránh bẫy tin đồn.',
          )
        }
        case 'ev_tech_clue': {
          const fee = choice.cost ?? 2_000_000
          if (base.cash < fee) return state
          const clue = 'Phân tích Tech: TechNova có đơn hàng thật, BYTEVN chỉ là sóng thổi P/E'
          const nextClues = state.clues.includes(clue) ? state.clues : [...state.clues, clue]
          return finishEncounter(
            { ...base, cash: base.cash - fee, clues: nextClues, feed: addFeed(base, 'Lưu báo cáo phân hóa nhóm Công Nghệ (−2M).') },
            'Đầu tư nghiên cứu phân hóa nhóm Tech (−2M).',
          )
        }
        case 'news_research_bonus': {
          const clue = 'Mùa BCTC: Ưu tiên doanh nghiệp trả cổ tức tiền mặt & dòng tiền dương'
          const nextClues = state.clues.includes(clue) ? state.clues : [...state.clues, clue]
          return finishEncounter(
            { ...base, cash: base.cash + 3_000_000, clues: nextClues, feed: addFeed(base, 'Hoàn tất đọc báo cáo quý (+3M phí nghiên cứu).') },
            'Nhận hoàn phí phân tích +3M & lưu insight.',
          )
        }
        case 'bank_save':
        case 'news_save_cash':
        case 'ev_rate_save': {
          const req = choice.cost ?? 20_000_000
          const amt = Math.min(base.cash, req)
          if (amt <= 0) return state
          return finishEncounter(
            { ...base, cash: base.cash - amt, savings: base.savings + amt, feed: addFeed(base, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ An Toàn.`) },
            `Quỹ An Toàn tăng lên ${vnd(base.savings + amt)} (1%/kỳ).`,
          )
        }
        case 'bank_repay': {
          const amt = Math.min(base.cash, base.debt, choice.cost ?? 20_000_000)
          if (amt <= 0) return state
          return finishEncounter(
            { ...base, cash: base.cash - amt, debt: base.debt - amt, feed: addFeed(base, `Trả nợ ${amt.toLocaleString('vi-VN')} VND.`) },
            `Dư nợ còn lại: ${vnd(base.debt - amt)}.`,
          )
        }
        case 'bank_clear_obl': {
          const amt = Math.min(base.cash, base.pendingObligations)
          if (amt <= 0) return state
          return finishEncounter(
            { ...base, cash: base.cash - amt, pendingObligations: base.pendingObligations - amt, feed: addFeed(base, `Tất toán sớm ${amt.toLocaleString('vi-VN')} VND nghĩa vụ chốt kỳ.`) },
            'Xóa sạch khoản nghĩa vụ trước khi qua Xuất Phát.',
          )
        }
        case 'ev_div':
          return finishEncounter(
            { ...base, cash: base.cash + 6_000_000, feed: addFeed(base, 'Nhận cổ tức đặc biệt +6.000.000 VND.') },
            'Cổ tức đặc biệt cộng thẳng vào tiền mặt.',
          )
        case 'ev_reinvest_power': {
          if (base.cash + 6_000_000 < 20_000_000) return state
          const withDiv = { ...base, cash: base.cash + 6_000_000 }
          const bought = applyBuyAsset(withDiv, 'POWERGRID', 20_000_000, true)
          return finishEncounter(bought, 'Nhận +6M cổ tức & tái đầu tư ngay 20M POWERGRID 0% phí.')
        }
        case 'ev_re_exit': {
          const sold = applySellAsset(base, 'LANDCO', 1, true)
          return finishEncounter(sold, 'Cơ cấu thoát 100% LANDCO 0% phí trước tin xấu BĐS.')
        }
        case 'ev_fee': {
          const fee = choice.cost ?? 3_000_000
          if (base.cash >= fee) {
            return finishEncounter(
              { ...base, cash: base.cash - fee, feed: addFeed(base, 'Hoàn tất phí lưu ký −3.000.000 VND.') },
              'Đã trả phí lưu ký kỳ này, không nợ chốt kỳ.',
            )
          }
          const shortfall = fee - base.cash
          return finishEncounter(
            { ...base, cash: 0, debt: base.debt + shortfall, feed: addFeed(base, 'Ghi nợ tạm phí lưu ký 3M.') },
            'Thiếu tiền mặt trả phí, ghi tạm vào dư nợ.',
          )
        }
        case 'ev_fee_defer': {
          const obl = choice.obligation ?? 3_600_000
          return finishEncounter(
            { ...base, pendingObligations: base.pendingObligations + obl, feed: addFeed(base, `Hoãn phí lưu ký ${shortM(obl)} về ô Xuất Phát.`) },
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

    case 'buy_asset': {
      if (state.phase !== 'rolling') return state
      const bought = applyBuyAsset(state, action.ticker, action.amountVnd, Boolean(action.feeFree))
      if (bought === state) return state
      return appendLedger(state, bought, {
        tileName: 'Bảng Điện',
        kind: 'trade',
        title: `Mua ${action.ticker}`,
        decision: `Chi ${shortM(state.cash - bought.cash)}${action.feeFree ? ' (0% phí)' : ' (phí 0,25%)'}`,
        note: `Giá ${(state.prices[action.ticker] / 1000).toFixed(1)}k · Danh mục ${bought.holdings.filter(h => h.shares > 0).length} mã.`,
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
        note: `Giá ${(state.prices[action.ticker] / 1000).toFixed(1)}k · Tiền mặt ${shortM(sold.cash)}.`,
      })
    }

    case 'subscribe_ipo': {
      if (state.phase !== 'rolling' || !state.ipoAvailable || state.ipoSubscribed) return state
      const bought = applyBuyAsset(state, 'SOLARX', action.amountVnd, true)
      if (bought.cash === state.cash) return state
      const after = { ...bought, ipoSubscribed: true }
      return appendLedger(state, after, {
        tileName: 'IPO Kỳ 2',
        kind: 'trade',
        title: 'Đăng Ký IPO SOLARX',
        decision: `Mua ${shortM(state.cash - after.cash)} (0% phí)`,
        note: `Giá IPO 20k · SOLARX mở bán ưu đãi Kỳ 2.`,
      })
    }

    case 'toggle_order': {
      if (state.phase !== 'rolling') return state
      const holding = state.holdings.find(h => h.ticker === action.ticker && h.shares > 0)
      if (!holding) return state
      const currentlyOn = action.orderType === 'stop_loss' ? holding.stopLossActive : holding.takeProfitActive
      if (!currentlyOn && countActiveOrders(state) >= STOCKS_WIN_GOALS.maxConditionalOrders) return state

      const orderName = action.orderType === 'stop_loss' ? 'Cắt lỗ (−12%)' : 'Chốt lời (+25%)'
      const after: StocksRunState = {
        ...state,
        holdings: state.holdings.map(h => {
          if (h.ticker !== action.ticker) return h
          return action.orderType === 'stop_loss'
            ? { ...h, stopLossActive: !h.stopLossActive }
            : { ...h, takeProfitActive: !h.takeProfitActive }
        }),
        feed: addFeed(state, `${currentlyOn ? 'Tắt' : 'Bật'} ${orderName} cho ${action.ticker}.`),
      }
      return appendLedger(state, after, {
        tileName: 'Lệnh Chờ',
        kind: 'order',
        title: `${currentlyOn ? 'Tắt' : 'Bật'} ${action.ticker}`,
        decision: orderName,
        note: `Đang bật ${countActiveOrders(after)}/${STOCKS_WIN_GOALS.maxConditionalOrders} lệnh chờ.`,
      })
    }

    case 'deposit_savings': {
      const amt = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        savings: state.savings + amt,
        feed: addFeed(state, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ An Toàn.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ An Toàn',
        kind: 'bank',
        title: 'Gửi Quỹ 1%/kỳ',
        decision: `Gửi ${shortM(amt)}`,
        note: `Quỹ An Toàn đạt ${vnd(after.savings)}.`,
      })
    }

    case 'withdraw_savings': {
      const amt = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        savings: state.savings - amt,
        cash: state.cash + amt,
        feed: addFeed(state, `Rút ${amt.toLocaleString('vi-VN')} VND về tiền mặt giao dịch.`),
      }
      return appendLedger(state, after, {
        tileName: 'Quỹ An Toàn',
        kind: 'bank',
        title: 'Rút Quỹ An Toàn',
        decision: `Rút ${shortM(amt)}`,
        note: `Quỹ An Toàn còn ${vnd(after.savings)}.`,
      })
    }

    case 'repay_debt': {
      const amt = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      const after: StocksRunState = {
        ...state,
        cash: state.cash - amt,
        debt: state.debt - amt,
        feed: addFeed(state, `Trả bớt nợ ${amt.toLocaleString('vi-VN')} VND.`),
      }
      return appendLedger(state, after, {
        tileName: 'Ngân Hàng',
        kind: 'bank',
        title: 'Trả Bớt Nợ',
        decision: `Trả ${shortM(amt)}`,
        note: `Nợ còn lại: ${vnd(after.debt)}.`,
      })
    }

    case 'continue_round': {
      if (state.phase !== 'round_report') return state
      if (state.round >= state.totalRounds) {
        const netWorth = computeStocksNetWorth(state)
        const distinctAssets = state.holdings.filter(h => h.shares > 0).length
        const won = netWorth >= STOCKS_WIN_GOALS.minNetWorth && distinctAssets >= STOCKS_WIN_GOALS.minDistinctAssets
        const stars: 0 | 1 | 2 | 3 = !won
          ? 0
          : netWorth >= 270_000_000 && state.debt === 0
            ? 3
            : netWorth >= 245_000_000 || distinctAssets >= 4
              ? 2
              : 1
        const rankTitle = netWorth < 0
          ? 'Cháy Tài Khoản Trên Sàn'
          : !won
            ? 'Chưa Đạt Mốc 220M & ≥ 3 Mã'
            : stars === 3
              ? 'Bậc Thầy Vượt Black Monday'
              : stars === 2
                ? 'Nhà Đầu Tư Kỷ Luật'
                : 'Sống Sót Qua Bão Sàn'

        return {
          ...state,
          phase: 'finished',
          outcome: netWorth < 0 ? 'bankrupt' : won ? 'won' : 'failed',
          stars,
          rankTitle,
          feed: addFeed(state, won ? `Hoàn thành Chương 3 (${rankTitle} · ${stars}★)!` : 'Kết thúc 6 kỳ Sàn Chứng Khoán.'),
        }
      }

      const nextRound = state.round + 1
      const nextScript = STOCK_ROUND_SCRIPTS[nextRound - 1] ?? STOCK_ROUND_SCRIPTS[0]
      return {
        ...state,
        round: nextRound,
        turnsInRound: 0,
        phase: 'rolling',
        ipoAvailable: nextRound === 2,
        vnxIndex: nextScript.vnxIndex,
        fearGreed: nextScript.fearGreed,
        feed: addFeed(state, `Mở ${nextScript.label}: ${nextScript.headline}`),
      }
    }

    default:
      return state
  }
}

export function getStocksCoachBrief(state: StocksRunState) {
  return analyzeStocksState(state, computeStocksNetWorth(state), countActiveOrders(state))
}

export function isStocksRunState(value: unknown): value is StocksRunState {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<StocksRunState>
  return candidate.schemaVersion === 1
    && candidate.chapterId === 'chapter-3'
    && typeof candidate.seed === 'string'
    && Number.isInteger(candidate.round)
    && candidate.round! >= 1
    && candidate.round! <= 6
    && Number.isInteger(candidate.position)
    && candidate.position! >= 0
    && candidate.position! < STOCK_TILES.length
    && Array.isArray(candidate.holdings)
    && Number.isSafeInteger(candidate.cash)
}
