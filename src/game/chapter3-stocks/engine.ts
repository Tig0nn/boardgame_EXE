import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeStocksState } from './coach.ts'
import { STOCK_ASSET_BY_TICKER, STOCK_ASSETS, STOCK_ROUND_SCRIPTS, STOCK_TILES, STOCKS_WIN_GOALS } from './data.ts'
import type {
  RoundMarketReport,
  StockEncounter,
  StockEncounterChoice,
  StockHolding,
  StocksAction,
  StocksRunState,
  StockTicker,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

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
    const choices: StockEncounterChoice[] = [
      { id: 'buy_25m', label: `Mua 25M ${tile.ticker} (Miễn phí 0%)`, detail: `Giá ${(livePrice / 1000).toFixed(1)}k · Định giá: ${valuation}.`, cost: 25_000_000 },
      { id: 'buy_45m', label: `Mua 45M ${tile.ticker} (Miễn phí 0%)`, detail: `${asset.sectorLabel} · Cổ tức ${(asset.dividendBps / 100).toFixed(1)}%/năm.`, cost: 45_000_000 },
    ]
    if (held) {
      choices.push({ id: 'sell_all', label: `Bán hết ${tile.ticker} (Miễn phí 0%)`, detail: `Đang nắm ${held.shares.toLocaleString('vi-VN')} đơn vị.`, cost: 0 })
    }
    choices.push({ id: 'skip', label: 'Quan sát thêm, không giao dịch', detail: 'Giữ nguyên tiền mặt.' })
    return {
      id,
      tileId,
      kind: tile.kind,
      ticker: tile.ticker,
      title: `${asset.name} (${tile.ticker})`,
      description: `${asset.note} Giá hiện tại: ${(livePrice / 1000).toFixed(1)}k · Định giá: ${valuation}.`,
      choices,
    }
  }

  if (tile.kind === 'ipo') {
    if (state.round === 2 && state.ipoAvailable && !state.ipoSubscribed) {
      return {
        id,
        tileId,
        kind: 'ipo',
        ticker: 'SOLARX',
        title: 'Mở Bán IPO · SolarX (Năng Lượng Xanh)',
        description: 'SOLARX chào sàn ở giá 20k (định giá Rẻ). Doanh nghiệp sạch, cổ tức đều và tăng trưởng tốt.',
        choices: [
          { id: 'ipo_30m', label: 'Đăng ký mua 30M SOLARX (20k)', detail: 'Ưu đãi IPO miễn phí giao dịch.', cost: 30_000_000 },
          { id: 'ipo_15m', label: 'Đăng ký nhẹ 15M SOLARX (20k)', detail: 'Thử nghiệm một phần vốn.', cost: 15_000_000 },
          { id: 'skip', label: 'Bỏ qua đợt IPO này', detail: 'Chờ cơ hội ở Sàn GD.' },
        ],
      }
    }
    return {
      id,
      tileId,
      kind: 'ipo',
      title: 'Cơ Hội Cổ Đông · Voucher & Chia Thưởng',
      description: 'Nhận quyền hoàn phí giao dịch & thưởng cổ tức tiền mặt cho nhà đầu tư kỷ luật.',
      choices: [
        { id: 'opp_bonus', label: 'Nhận thưởng cổ đông +5.000.000 VND', detail: 'Cộng trực tiếp vào tiền mặt ngay.' },
        { id: 'skip', label: 'Đi tiếp trên sàn', detail: 'Quay lại tung xúc xắc.' },
      ],
    }
  }

  if (tile.kind === 'exchange') {
    return {
      id,
      tileId,
      kind: 'exchange',
      title: 'Sàn Giao Dịch Tổng Hợp · Lệnh 0% Phí',
      description: 'Chọn nhanh 1 cổ phiếu trụ cột hoặc Vàng SJC ngay tại quầy trung tâm với 0% phí.',
      choices: [
        { id: 'ex_technova', label: 'Mua 30M TECHNOVA (Công nghệ)', detail: `Giá ${(state.prices.TECHNOVA / 1000).toFixed(1)}k · Tăng trưởng mạnh.`, cost: 30_000_000 },
        { id: 'ex_powergrid', label: 'Mua 30M POWERGRID (Năng lượng)', detail: `Giá ${(state.prices.POWERGRID / 1000).toFixed(1)}k · Cổ tức 6%.`, cost: 30_000_000 },
        { id: 'ex_gold', label: 'Mua 30M Vàng SJC (GOLD)', detail: `Giá ${(state.prices.GOLD / 1000).toFixed(1)}k · Trú ẩn qua bão.`, cost: 30_000_000 },
        { id: 'skip', label: 'Chỉ xem bảng giá, đi tiếp', detail: 'Có thể tự mua trong Túi đồ.' },
      ],
    }
  }

  if (tile.kind === 'report') {
    const clueMsg = tileId === 4
      ? 'Báo cáo LANDCO lộ dấu hiệu bất thường: lợi nhuận tăng nhưng dòng tiền kinh doanh (CFO) âm sâu!'
      : 'Cục Giám Sát cảnh báo BYTEVN: P/E quá đắt và khối lượng tăng dị thường không có tin thật!'
    return {
      id,
      tileId,
      kind: 'report',
      title: tile.name,
      description: `Phát hiện thông tin quan trọng miễn phí: "${clueMsg}"`,
      choices: [
        { id: 'save_clue', label: 'Lưu cảnh báo vào Nhật ký Sàn', detail: 'Nhận ngay manh mối thật & +2M hoàn phí nghiên cứu.' },
      ],
    }
  }

  if (tile.kind === 'bank') {
    const choices: StockEncounterChoice[] = [
      { id: 'bank_save', label: 'Gửi Quỹ An Toàn +20.000.000 VND', detail: 'Sinh lãi 1%/kỳ, rút ra bất kỳ lúc nào.', cost: 20_000_000 },
    ]
    if (state.debt > 0) {
      choices.push({ id: 'bank_repay', label: 'Trả bớt 20.000.000 VND nợ cũ', detail: 'Giảm gánh nặng lãi 1,5%/kỳ.', cost: Math.min(state.debt, 20_000_000) })
    }
    choices.push({ id: 'skip', label: 'Tiếp tục giao dịch', detail: 'Quay lại bàn cờ.' })
    return {
      id,
      tileId,
      kind: 'bank',
      title: tile.name,
      description: `Tiền mặt: ${state.cash.toLocaleString('vi-VN')} VND · Quỹ an toàn: ${state.savings.toLocaleString('vi-VN')} VND · Nợ: ${state.debt.toLocaleString('vi-VN')} VND.`,
      choices,
    }
  }

  if (tile.kind === 'news') {
    return rollRand < 0.5
      ? {
          id,
          tileId,
          kind: 'news',
          title: 'Tin Đồn "ByteVN Chắc Chắn x3"',
          description: 'Mạng xã hội râm ran lời mời vào mạnh BYTEVN. Bạn phản ứng thế nào?',
          choices: [
            { id: 'ignore_hype', label: 'Bỏ qua tin đồn, giữ kỷ luật', detail: 'Tránh bẫy Bơm Xả và lưu cảnh báo vào Nhật ký.' },
            { id: 'buy_25m_bytevn', label: 'Thử theo sóng 15M BYTEVN', detail: 'Cảnh báo: rủi ro sập sâu −46% ở Kỳ 3.', cost: 15_000_000 },
          ],
        }
      : {
          id,
          tileId,
          kind: 'news',
          title: 'Bản Tin Ngành Phòng Thủ & Vàng',
          description: 'Chuyên gia khuyến nghị luôn giữ ít nhất 3 nhóm tài sản và bật Lệnh Cắt Lỗ trước Kỳ 6.',
          choices: [
            { id: 'buy_20m_gold', label: 'Mua thêm 20M Vàng SJC (GOLD)', detail: 'Tăng lớp giáp phòng thủ danh mục.', cost: 20_000_000 },
            { id: 'skip', label: 'Ghi nhớ bản tin', detail: 'Quay lại tung xúc xắc.' },
          ],
        }
  }

  return {
    id,
    tileId,
    kind: 'event',
    title: rollRand < 0.5 ? 'Cổ Tức Đặc Biệt Giữa Kỳ' : 'Phí Lưu Ký & Kiểm Toán Hệ Thống',
    description: rollRand < 0.5
      ? 'Các doanh nghiệp làm ăn thật chia thưởng cổ tức bất ngờ cho cổ đông.'
      : 'Sở Giao Dịch thu phí lưu ký & hạ tầng hệ thống định kỳ.',
    choices: rollRand < 0.5
      ? [{ id: 'ev_div', label: 'Nhận thưởng +6.000.000 VND', detail: 'Cộng trực tiếp vào Tiền mặt.' }]
      : [{ id: 'ev_fee', label: 'Hoàn tất phí (−3.000.000 VND)', detail: 'Duy trì tài khoản sạch.', cost: 3_000_000 }],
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
  nextCash += dividendIncome + savingsInterest - debtInterest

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
    triggeredOrders,
    netWorthAfter,
    holdingsCount,
    advisorNote,
  }

  return {
    ...nextStateSnapshot,
    phase: 'round_report',
    pendingEncounter: null,
    lastRoundReport: report,
    reports: [...state.reports, report],
    feed: addFeed(state, `Qua Xuất Phát · Chốt ${script.label}: Tài sản ròng ${netWorthAfter.toLocaleString('vi-VN')} VND.`),
  }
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
      const base: StocksRunState = { ...state, pendingEncounter: null, phase: 'rolling' }

      switch (choice.id) {
        case 'buy_25m':
        case 'buy_45m':
          return enc.ticker ? applyBuyAsset(base, enc.ticker, choice.cost ?? 25_000_000, true) : base
        case 'sell_all':
          return enc.ticker ? applySellAsset(base, enc.ticker, 1, true) : base
        case 'ipo_30m':
        case 'ipo_15m': {
          const bought = applyBuyAsset(base, 'SOLARX', choice.cost ?? 15_000_000, true)
          if (bought.cash === base.cash) return base
          return { ...bought, ipoSubscribed: true }
        }
        case 'opp_bonus':
          return { ...base, cash: base.cash + 5_000_000, feed: addFeed(base, 'Nhận thưởng cổ đông +5.000.000 VND.') }
        case 'ex_technova':
          return applyBuyAsset(base, 'TECHNOVA', 30_000_000, true)
        case 'ex_powergrid':
          return applyBuyAsset(base, 'POWERGRID', 30_000_000, true)
        case 'ex_gold':
        case 'buy_20m_gold':
          return applyBuyAsset(base, 'GOLD', choice.cost ?? 20_000_000, true)
        case 'buy_25m_bytevn':
          return applyBuyAsset(base, 'BYTEVN', choice.cost ?? 15_000_000, true)
        case 'save_clue': {
          const clueText = enc.tileId === 4
            ? 'LANDCO: CFO âm nặng, rủi ro sập ở Kỳ 4'
            : 'BYTEVN: P/E quá đắt & bị lái, rủi ro xả ở Kỳ 3'
          const nextClues = state.clues.includes(clueText) ? state.clues : [...state.clues, clueText]
          return { ...base, cash: base.cash + 2_000_000, clues: nextClues, feed: addFeed(base, `Lưu cảnh báo: ${clueText} (+2M).`) }
        }
        case 'ignore_hype': {
          const clue = 'Từ chối lời mời x3 BYTEVN để tránh bẫy Bơm Xả'
          return { ...base, clues: state.clues.includes(clue) ? state.clues : [...state.clues, clue], feed: addFeed(base, clue) }
        }
        case 'bank_save': {
          const amt = Math.min(base.cash, choice.cost ?? 20_000_000)
          if (amt <= 0) return base
          return { ...base, cash: base.cash - amt, savings: base.savings + amt, feed: addFeed(base, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ An Toàn.`) }
        }
        case 'bank_repay': {
          const amt = Math.min(base.cash, base.debt, choice.cost ?? 20_000_000)
          if (amt <= 0) return base
          return { ...base, cash: base.cash - amt, debt: base.debt - amt, feed: addFeed(base, `Trả nợ ${amt.toLocaleString('vi-VN')} VND.`) }
        }
        case 'ev_div':
          return { ...base, cash: base.cash + 6_000_000, feed: addFeed(base, 'Nhận cổ tức đặc biệt +6.000.000 VND.') }
        case 'ev_fee': {
          const fee = choice.cost ?? 3_000_000
          if (base.cash >= fee) {
            return { ...base, cash: base.cash - fee, feed: addFeed(base, 'Hoàn tất phí lưu ký −3.000.000 VND.') }
          }
          const shortfall = fee - base.cash
          return { ...base, cash: 0, debt: base.debt + shortfall, feed: addFeed(base, 'Ghi nợ tạm phí lưu ký 3M.') }
        }
        case 'skip':
        default:
          return { ...base, feed: addFeed(base, `Tiếp tục trên sàn tại "${STOCK_TILES[state.position]?.shortName ?? 'Sàn'}".`) }
      }
    }

    case 'buy_asset':
      if (state.phase !== 'rolling') return state
      return applyBuyAsset(state, action.ticker, action.amountVnd, Boolean(action.feeFree))

    case 'sell_asset':
      if (state.phase !== 'rolling') return state
      return applySellAsset(state, action.ticker, action.shareRatio, Boolean(action.feeFree))

    case 'subscribe_ipo': {
      if (state.phase !== 'rolling' || !state.ipoAvailable || state.ipoSubscribed) return state
      const bought = applyBuyAsset(state, 'SOLARX', action.amountVnd, true)
      if (bought.cash === state.cash) return state
      return { ...bought, ipoSubscribed: true }
    }

    case 'toggle_order': {
      if (state.phase !== 'rolling') return state
      const holding = state.holdings.find(h => h.ticker === action.ticker && h.shares > 0)
      if (!holding) return state
      const currentlyOn = action.orderType === 'stop_loss' ? holding.stopLossActive : holding.takeProfitActive
      if (!currentlyOn && countActiveOrders(state) >= STOCKS_WIN_GOALS.maxConditionalOrders) return state

      return {
        ...state,
        holdings: state.holdings.map(h => {
          if (h.ticker !== action.ticker) return h
          return action.orderType === 'stop_loss'
            ? { ...h, stopLossActive: !h.stopLossActive }
            : { ...h, takeProfitActive: !h.takeProfitActive }
        }),
        feed: addFeed(
          state,
          `${currentlyOn ? 'Tắt' : 'Bật'} ${action.orderType === 'stop_loss' ? 'Cắt lỗ (−12%)' : 'Chốt lời (+25%)'} cho ${action.ticker}.`,
        ),
      }
    }

    case 'deposit_savings': {
      const amt = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      return {
        ...state,
        cash: state.cash - amt,
        savings: state.savings + amt,
        feed: addFeed(state, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ An Toàn.`),
      }
    }

    case 'withdraw_savings': {
      const amt = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      return {
        ...state,
        savings: state.savings - amt,
        cash: state.cash + amt,
        feed: addFeed(state, `Rút ${amt.toLocaleString('vi-VN')} VND về tiền mặt giao dịch.`),
      }
    }

    case 'repay_debt': {
      const amt = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amt <= 0) return state
      return {
        ...state,
        cash: state.cash - amt,
        debt: state.debt - amt,
        feed: addFeed(state, `Trả bớt nợ ${amt.toLocaleString('vi-VN')} VND.`),
      }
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
