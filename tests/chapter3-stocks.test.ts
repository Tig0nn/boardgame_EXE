import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeBreakEvenPrice,
  computeMarginLimit,
  computeMarginRatio,
  computePortfolioValue,
  computeStocksNetWorth,
  countActiveOrders,
  createStocksRun,
  getStocksCoachBrief,
  getTickerFundamentals,
  isStocksRunState,
  reduceStocksRun,
  STOCK_ASSETS,
  STOCK_ROUND_SCRIPTS,
  STOCK_TILES,
  STOCKS_RATES,
  STOCKS_WIN_GOALS,
  type StocksAction,
  type StocksRunState,
} from '../src/game/chapter3-stocks/index.ts'

function safeEncounterChoice(state: StocksRunState): string {
  const enc = state.pendingEncounter
  assert.ok(enc, 'Expected pending encounter')
  const preferred = ['save_clue', 'ignore_hype', 'ev_div', 'opp_bonus', 'skip']
  for (const id of preferred) {
    if (enc.choices.some(c => c.id === id)) return id
  }
  return enc.choices[enc.choices.length - 1]!.id
}

function advanceOneFullLap(start: StocksRunState): StocksRunState {
  let s = start
  let guard = 0
  while (s.phase !== 'round_report' && s.phase !== 'finished') {
    guard += 1
    assert.ok(guard <= 30, 'Round loop exceeded safety guard')
    if (s.phase === 'rolling') {
      s = reduceStocksRun(s, { type: 'roll_dice' })
    } else if (s.phase === 'encounter') {
      s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: safeEncounterChoice(s) })
    }
  }
  return s
}

test('board has 18 tiles, schema v2, 9 VN2026 assets (VN30ETF & GOLD chi), replay determinism and Ch2 carryover', () => {
  assert.equal(STOCK_TILES.length, 18)
  assert.equal(STOCK_ASSETS.length, 9)
  assert.equal(STOCKS_WIN_GOALS.totalRounds, 6)
  assert.equal(STOCKS_WIN_GOALS.minNetWorth, 165_000_000)

  const etf = STOCK_ASSETS.find(a => a.ticker === 'VN30ETF')
  const gold = STOCK_ASSETS.find(a => a.ticker === 'GOLD')
  assert.ok(etf && etf.lotSize === 100 && etf.initialPrice === 24_000)
  assert.ok(gold && gold.lotSize === 1 && gold.unitLabel === 'chỉ' && gold.initialPrice === 9_200_000)

  const autoA = createStocksRun()
  const autoB = createStocksRun()
  assert.equal(autoA.schemaVersion, 2)
  assert.equal(isStocksRunState({ ...autoA, schemaVersion: 1 }), false)
  assert.notEqual(autoA.seed, autoB.seed)

  const carry = createStocksRun('carry-seed', { startingCash: 15_000_000, initialDebt: 6_500_000 })
  assert.equal(autoA.phase, 'setup')
  assert.equal(carry.phase, 'setup')
  assert.equal(reduceStocksRun(carry, { type: 'roll_dice' }), carry, 'Must choose initial strategy before rolling')
  assert.equal(carry.startingCash, 15_000_000)
  assert.equal(carry.cash, 15_000_000)
  assert.equal(carry.debt, 6_500_000)
  assert.equal(isStocksRunState(carry), true)

  let repA = reduceStocksRun(
    createStocksRun('deterministic-replay', { startingCash: 120_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )
  let repB = reduceStocksRun(
    createStocksRun('deterministic-replay', { startingCash: 120_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )
  for (let i = 0; i < 4; i++) {
    repA = reduceStocksRun(repA, { type: 'roll_dice' })
    repB = reduceStocksRun(repB, { type: 'roll_dice' })
    assert.equal(repA.lastDice, repB.lastDice)
    assert.equal(repA.position, repB.position)
    if (repA.phase === 'encounter') {
      repA = reduceStocksRun(repA, { type: 'resolve_encounter', choiceId: safeEncounterChoice(repA) })
      repB = reduceStocksRun(repB, { type: 'resolve_encounter', choiceId: safeEncounterChoice(repB) })
    }
  }
})

test('spoiler-free guarantee: data, tiles, round scripts & coach expose fundamentals without leaking future crashes', () => {
  const forbidden = ['Kỳ 3', 'Kỳ 4', 'Kỳ 6', 'Black Monday', 'Đỉnh Giả', 'bẫy Bơm Xả']
  const corpus = JSON.stringify({ STOCK_ASSETS, STOCK_TILES, STOCK_ROUND_SCRIPTS })
  for (const term of forbidden) {
    assert.equal(corpus.includes(term), false, `Found spoiler phrase "${term}" in static catalog`)
  }

  let s = reduceStocksRun(
    createStocksRun('no-spoil', { startingCash: 120_000_000 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )
  s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'BYTEVN', lots: 10, feeFree: true })
  s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'LANDCO', lots: 10, feeFree: true })

  const landF = getTickerFundamentals(s, 'LANDCO')
  const byteF = getTickerFundamentals(s, 'BYTEVN')
  assert.equal(landF.ocfStatus, 'negative')
  assert.ok((landF.debtToEquity ?? 0) >= 2.5)
  assert.ok((byteF.pe ?? 0) >= 35)
  assert.ok((byteF.roePct ?? 100) <= 4)

  const coachJson = JSON.stringify(getStocksCoachBrief(s))
  assert.equal(coachJson.includes(s.seed), false)
  for (const term of forbidden) {
    assert.equal(coachJson.includes(term), false, `Found spoiler phrase "${term}" in coach brief`)
  }
  assert.ok(coachJson.includes('P/E') || coachJson.includes('OCF'))
})

test('HOSE 100-lot sizing, 0.15% fee, 0.1% sell tax, 5% dividend PIT, Gold spread 1.5%, savings 1.25% & bondFund 1.8%', () => {
  const s0 = reduceStocksRun(
    createStocksRun('trade-rules', { startingCash: 150_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )

  // Lẻ < 1 lô 100 cp vẫn quy tròn lô 100 cp
  const vnbPaidFee = reduceStocksRun(s0, { type: 'buy_lots', ticker: 'VNB', lots: 10, feeFree: false })
  const vnbFreeFee = reduceStocksRun(s0, { type: 'buy_lots', ticker: 'VNB', lots: 10, feeFree: true })
  assert.equal(vnbPaidFee.holdings[0]!.shares, 1_000)
  const grossBuy = 1_000 * 28_000
  const feeBuy = Math.round(grossBuy * STOCKS_RATES.brokerageFeePct)
  assert.equal(feeBuy, 42_000)
  assert.equal(vnbPaidFee.cash, 150_000_000 - grossBuy - feeBuy)
  assert.equal(vnbFreeFee.cash, 150_000_000 - grossBuy)

  // Bán 50% (5 lô = 500 cp) thu thuế bán 0,1% + phí 0,15%
  const soldHalf = reduceStocksRun(vnbFreeFee, { type: 'sell_asset', ticker: 'VNB', shareRatio: 0.5, feeFree: false })
  const halfGross = 500 * 28_000
  const sellFee = Math.round(halfGross * 0.0015)
  const sellTax = Math.round(halfGross * 0.001)
  assert.equal(soldHalf.cash, vnbFreeFee.cash + halfGross - sellFee - sellTax)
  assert.ok(computeBreakEvenPrice(28_000, 'VNB') > 28_000)

  // Mua & bán Vàng theo chỉ (9.2M/chỉ) áp dụng spread 1.5%
  const goldBought = reduceStocksRun(s0, { type: 'buy_lots', ticker: 'GOLD', lots: 2, feeFree: false })
  assert.equal(goldBought.cash, 150_000_000 - 18_400_000)
  const goldSold = reduceStocksRun(goldBought, { type: 'sell_asset', ticker: 'GOLD', shareRatio: 1, feeFree: false })
  const goldSellProceeds = 2 * Math.round(9_200_000 * (1 - 0.015))
  assert.equal(goldSold.cash, goldBought.cash + goldSellProceeds)
  assert.ok(computeBreakEvenPrice(9_200_000, 'GOLD') > 9_300_000)

  // Gửi Tiết kiệm 1.25%, Quỹ Trái Phiếu 1.8% & Cổ tức quý POWERGRID (6%/năm -> 1.5%/quý trừ 5% thuế)
  let s1 = reduceStocksRun(s0, { type: 'deposit_savings', amount: 20_000_000 })
  s1 = reduceStocksRun(s1, { type: 'deposit_bond_fund', amount: 20_000_000 })
  s1 = reduceStocksRun(s1, { type: 'buy_lots', ticker: 'POWERGRID', lots: 20, feeFree: true })
  const r1Settled = advanceOneFullLap(s1)
  const rep = r1Settled.lastRoundReport!
  assert.equal(rep.savingsInterest, Math.round(20_000_000 * 0.0125))
  assert.equal(rep.bondFundIncome, Math.round(20_000_000 * 0.018))
  assert.equal(rep.dividendTaxPaid, Math.round(rep.dividendGross * 0.05))
  assert.equal(rep.dividendIncome, rep.dividendGross - rep.dividendTaxPaid)

  // Qua Q2 mở IPO SOLARX
  const q2 = reduceStocksRun(r1Settled, { type: 'continue_round', nextStance: 'offensive', journalNote: 'Đón IPO SolarX' })
  assert.equal(q2.round, 2)
  assert.equal(q2.ipoAvailable, true)
  const ipoBought = reduceStocksRun(q2, { type: 'subscribe_ipo', amountVnd: 20_000_000 })
  assert.equal(ipoBought.ipoSubscribed, true)
  assert.equal(ipoBought.holdings.find(h => h.ticker === 'SOLARX')?.shares, 1_000)
})

test('Margin lending (40% LTV, 3%/qtr), Call Margin liquidation (< 35%) on BYTEVN plunge, custom SL/TP & Quarterly Journal', () => {
  let s = reduceStocksRun(
    createStocksRun('margin-journal', { startingCash: 100_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )
  // Mua 90M BYTEVN (60 lô) và vay tối đa 40% Margin (~36M)
  s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'BYTEVN', lots: 60, feeFree: true })
  const maxMargin = computeMarginLimit(s)
  assert.equal(maxMargin, Math.floor(90_000_000 * 0.40))
  // Clamp tại trần Margin 40% và chặn vay thêm khi đã chạm trần
  s = reduceStocksRun(s, { type: 'borrow_margin', amount: maxMargin + 10_000_000 })
  assert.equal(s.marginDebt, maxMargin)
  assert.equal(reduceStocksRun(s, { type: 'borrow_margin', amount: 1_000_000 }), s)
  assert.equal(Math.round(computeMarginRatio(s) * 100), 60)

  // Thử Lệnh Điều Kiện tùy chỉnh mốc -8% và +35% + giới hạn 3 lệnh
  s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'VNB', lots: 5, feeFree: true })
  s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'FOODMART', lots: 2, feeFree: true })
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'VNB', orderType: 'stop_loss', pct: 8 })
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'VNB', orderType: 'take_profit', pct: 35 })
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'FOODMART', orderType: 'stop_loss', pct: 18 })
  assert.equal(countActiveOrders(s), 3)
  assert.equal(
    reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'FOODMART', orderType: 'take_profit', pct: 15 }),
    s,
    'Phải chặn khi đã đạt trần 3 lệnh chờ',
  )
  // Tắt lại lệnh trên VNB & giữ Margin để test Call Margin Q3
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'VNB', orderType: 'stop_loss', pct: null })
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'VNB', orderType: 'take_profit', pct: null })
  s = reduceStocksRun(s, { type: 'set_order_threshold', ticker: 'FOODMART', orderType: 'stop_loss', pct: null })

  // Chốt Q1 -> chọn chiến lược 'offensive' trong Nhật ký -> Q2 -> chốt Q2 -> kiểm tra đối chiếu 'aligned' -> bơm thêm Margin Q2 trước Q3 BYTEVN -38%
  s = advanceOneFullLap(s)
  s = reduceStocksRun(s, { type: 'continue_round', nextStance: 'offensive', journalNote: 'Kỳ vọng Q2 tăng tốt' })
  s = advanceOneFullLap(s)
  assert.equal(s.lastRoundReport?.journalReview?.verdict, 'aligned')
  assert.equal(s.journal[0]?.verdict, 'aligned')
  s = reduceStocksRun(s, { type: 'continue_round', nextStance: 'offensive', journalNote: 'Ôm full margin Q3' })

  // Chốt hết VNB & FOODMART để tập trung 100% all-in BYTEVN + Margin kịch trần kiểm chứng Call Margin (< 35%)
  s = reduceStocksRun(s, { type: 'sell_asset', ticker: 'VNB', shareRatio: 1, feeFree: true })
  s = reduceStocksRun(s, { type: 'sell_asset', ticker: 'FOODMART', shareRatio: 1, feeFree: true })
  for (let pass = 0; pass < 3; pass++) {
    const lotsByte = Math.floor(s.cash / (s.prices.BYTEVN * 100 * 1.0015))
    if (lotsByte > 0) s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'BYTEVN', lots: lotsByte })
    const room = computeMarginLimit(s) - s.marginDebt
    if (room > 0) s = reduceStocksRun(s, { type: 'borrow_margin', amount: room })
  }

  s = advanceOneFullLap(s) // Q3: BYTEVN -38%
  assert.ok(s.lastRoundReport!.marginInterestPaid > 0)
  if (s.marginCallsCount === 0) {
    s = reduceStocksRun(s, { type: 'continue_round', nextStance: 'offensive' })
    s = advanceOneFullLap(s) // Q4: BYTEVN tiếp tục -18% -> Tỷ lệ ký quỹ tụt dưới 35%, chắc chắn Call Margin
  }
  assert.ok(s.marginCallsCount >= 1, 'Expected Call Margin to trigger when concentrated BYTEVN falls below 35% equity ratio')
  assert.ok(s.lastRoundReport!.marginCallMessages.length >= 1)
})

test('100-seed 6-quarter simulation verifies invariants and disciplined diversified play wins >=60/100 beating trap play', () => {
  const act = (state: StocksRunState, action: StocksAction) => reduceStocksRun(state, action)

  const runStrategy = (seed: string, mode: 'disciplined' | 'trap'): StocksRunState => {
    let s = reduceStocksRun(
      createStocksRun(seed, { startingCash: 120_000_000, initialDebt: 0 }),
      { type: 'select_strategy', strategyId: 'cash_only' },
    )

    if (mode === 'disciplined') {
      s = act(s, { type: 'buy_asset', ticker: 'POWERGRID', amountVnd: 30_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'VNB', amountVnd: 26_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'VN30ETF', amountVnd: 24_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'TECHNOVA', amountVnd: 32_000_000, feeFree: true })
    } else {
      s = act(s, { type: 'buy_asset', ticker: 'BYTEVN', amountVnd: 75_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'LANDCO', amountVnd: 40_000_000, feeFree: true })
      const lim = computeMarginLimit(s)
      if (lim > 0) s = act(s, { type: 'borrow_margin', amount: lim })
    }

    for (let r = 1; r <= 6; r++) {
      if (mode === 'disciplined') {
        if (r === 2 && s.ipoAvailable && !s.ipoSubscribed && s.cash >= 16_000_000) {
          s = act(s, { type: 'subscribe_ipo', amountVnd: Math.min(24_000_000, s.cash) })
        }
        if (r === 5) {
          // Chốt bớt 50% TechNova & phân bổ sang Vàng chỉ + bật Cắt lỗ -12% trước quý biến động cuối
          if (s.holdings.some(h => h.ticker === 'TECHNOVA' && h.shares >= 200)) {
            s = act(s, { type: 'sell_asset', ticker: 'TECHNOVA', shareRatio: 0.5, feeFree: true })
          }
          if (s.cash >= s.prices.GOLD * 2) {
            s = act(s, { type: 'buy_lots', ticker: 'GOLD', lots: 2, feeFree: true })
          }
          const techHeld = s.holdings.find(h => h.ticker === 'TECHNOVA' && h.shares > 0)
          if (techHeld && techHeld.stopLossPct === null && countActiveOrders(s) < 3) {
            s = act(s, { type: 'set_order_threshold', ticker: 'TECHNOVA', orderType: 'stop_loss', pct: 12 })
          }
        }
      }

      s = advanceOneFullLap(s)
      assert.equal(s.phase, 'round_report')
      s = act(s, { type: 'continue_round', nextStance: mode === 'disciplined' && r >= 5 ? 'defensive' : 'balanced' })
    }

    assert.equal(s.phase, 'finished')
    return s
  }

  let disciplinedWins = 0
  let disciplinedTotalNw = 0
  let trapTotalNw = 0

  for (let i = 0; i < 100; i++) {
    const seed = `ch3-v2-${i}`
    const dEnd = runStrategy(seed, 'disciplined')
    const tEnd = runStrategy(seed, 'trap')

    const dNw = computeStocksNetWorth(dEnd)
    const tNw = computeStocksNetWorth(tEnd)
    assert.ok(Number.isFinite(dNw) && Number.isFinite(tNw))
    assert.ok(dEnd.cash >= 0 && tEnd.cash >= 0)
    assert.equal(
      computePortfolioValue(dEnd) + dEnd.cash + dEnd.savings + dEnd.bondFund - dEnd.debt - dEnd.marginDebt - dEnd.pendingObligations,
      dNw,
    )

    if (dEnd.outcome === 'won') disciplinedWins += 1
    disciplinedTotalNw += dNw
    trapTotalNw += tNw
  }

  assert.ok(disciplinedWins >= 60, `Expected >= 60/100 wins at 165M target, got ${disciplinedWins}/100`)
  assert.ok(
    disciplinedTotalNw > trapTotalNw * 1.4,
    `Disciplined avg NW (${Math.round(disciplinedTotalNw / 100)}) should strongly beat trap avg NW (${Math.round(trapTotalNw / 100)})`,
  )
})

test('all Chapter 3 encounter kinds provide pre-decision facts, >=2 choices with impactChips, and balanced ledger', () => {
  const seenKinds = new Set<string>()

  for (let i = 0; i < 32; i++) {
    let s = reduceStocksRun(
      createStocksRun(`ch3-cov-${i}`, { startingCash: 120_000_000, initialDebt: 0 }),
      { type: 'select_strategy', strategyId: 'cash_only' },
    )
    if (i % 2 === 0) {
      s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'VNB', lots: 7, feeFree: true })
    }
    for (let r = 1; r <= 2; r++) {
      let guard = 0
      while (s.phase !== 'round_report' && s.phase !== 'finished' && guard < 40) {
        guard += 1
        if (s.phase === 'rolling') {
          s = reduceStocksRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          const enc = s.pendingEncounter
          seenKinds.add(enc.kind)
          assert.ok((enc.facts?.length ?? 0) >= 2, `Missing facts on Ch3 encounter ${enc.kind}: ${enc.title}`)
          assert.ok(enc.choices.length >= 2, `Expected >=2 choices on Ch3 encounter ${enc.kind}: ${enc.title}`)
          for (const ch of enc.choices) {
            assert.ok((ch.impactChips?.length ?? 0) >= 1, `Missing impactChips on choice ${ch.id} in ${enc.title}`)
          }
          const safe = enc.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash) ?? enc.choices[enc.choices.length - 1]!
          s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: safe.id })
        } else {
          break
        }
      }
      if (s.phase === 'round_report') {
        s = reduceStocksRun(s, { type: 'continue_round', nextStance: 'balanced' })
      }
    }

    assert.ok(s.ledger.length >= 4, 'Expected ledger entries across 2 rounds')
    for (let idx = 0; idx < s.ledger.length; idx++) {
      const entry = s.ledger[idx]!
      assert.equal(entry.seq, s.ledger.length - idx, 'Ledger seq should decrement monotonically from newest')
      assert.equal(entry.cashBefore + entry.cashDelta, entry.cashAfter, `Cash invariant mismatch at seq #${entry.seq}`)
    }
  }

  for (const requiredKind of ['stock', 'ipo', 'gold', 'bank', 'report', 'news', 'exchange', 'event']) {
    assert.ok(seenKinds.has(requiredKind), `Expected coverage of Ch3 tile kind '${requiredKind}', saw: ${[...seenKinds].join(', ')}`)
  }
})

test('Ch3 deferred START obligations (ev_fee_defer) accumulate, deduct on round_report, reset to 0, and log ledger', () => {
  let foundState: StocksRunState | null = null
  for (let i = 0; i < 80 && !foundState; i++) {
    let s = reduceStocksRun(
      createStocksRun(`ch3-obl-${i}`, { startingCash: 100_000_000, initialDebt: 0 }),
      { type: 'select_strategy', strategyId: 'cash_only' },
    )
    for (let r = 1; r <= 2 && !foundState; r++) {
      let guard = 0
      while (s.phase !== 'round_report' && s.phase !== 'finished' && guard < 40) {
        guard += 1
        if (s.phase === 'rolling') {
          s = reduceStocksRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          if (s.pendingEncounter.choices.some(c => c.id === 'ev_fee_defer')) {
            foundState = s
            break
          }
          const safe = s.pendingEncounter.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash)
            ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!
          s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: safe.id })
        } else {
          break
        }
      }
      if (!foundState && s.phase === 'round_report') {
        s = reduceStocksRun(s, { type: 'continue_round' })
      }
    }
  }

  assert.ok(foundState, 'Expected a deterministic seed to land on ev_fee_defer encounter')
  const cashBeforeDefer = foundState.cash
  let s = reduceStocksRun(foundState, { type: 'resolve_encounter', choiceId: 'ev_fee_defer' })
  assert.equal(s.cash, cashBeforeDefer)
  assert.equal(s.pendingObligations, 3_600_000)
  assert.equal(s.ledger[0]?.obligationAfter, 3_600_000)

  let guard = 0
  while (s.phase !== 'round_report' && s.phase !== 'finished' && guard < 40) {
    guard += 1
    if (s.phase === 'rolling') {
      s = reduceStocksRun(s, { type: 'roll_dice' })
    } else if (s.phase === 'encounter' && s.pendingEncounter) {
      const safe = s.pendingEncounter.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash)
        ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!
      s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: safe.id })
    } else {
      break
    }
  }

  assert.equal(s.phase, 'round_report')
  assert.equal(s.pendingObligations, 0)
  assert.equal(s.lastRoundReport?.obligationsPaid, 3_600_000)
  assert.equal(s.ledger[0]?.kind, 'round_close')
  assert.equal(s.ledger[0]?.obligationAfter, 0)
  for (let idx = 0; idx < s.ledger.length; idx++) {
    const entry = s.ledger[idx]!
    assert.equal(entry.seq, s.ledger.length - idx)
    assert.equal(entry.cashBefore + entry.cashDelta, entry.cashAfter)
  }
})

test('Ch3 setup strategies (cash_only, defensive, balanced) initialize portfolio presets & ledger cleanly', () => {
  const cashOnly = reduceStocksRun(
    createStocksRun('strat-cash', { startingCash: 120_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'cash_only' },
  )
  assert.equal(cashOnly.phase, 'rolling')
  assert.equal(cashOnly.cash, 120_000_000)
  assert.equal(cashOnly.holdings.length, 0)
  assert.equal(cashOnly.ledger[0]?.kind, 'setup')

  const defensive = reduceStocksRun(
    createStocksRun('strat-def', { startingCash: 120_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'defensive' },
  )
  assert.equal(defensive.phase, 'rolling')
  assert.equal(defensive.holdings.filter(h => h.shares > 0).length, 3)
  assert.ok(defensive.holdings.some(h => h.ticker === 'VN30ETF' && h.shares > 0))
  assert.ok(defensive.holdings.some(h => h.ticker === 'POWERGRID' && h.shares > 0))
  assert.ok(defensive.holdings.some(h => h.ticker === 'GOLD' && h.shares === 2))
  assert.equal(computeStocksNetWorth(defensive), 120_000_000, '0%-fee setup preserves net worth')
  assert.equal(defensive.ledger[0]?.kind, 'setup')

  const balanced = reduceStocksRun(
    createStocksRun('strat-bal', { startingCash: 120_000_000, initialDebt: 0 }),
    { type: 'select_strategy', strategyId: 'balanced' },
  )
  assert.equal(balanced.phase, 'rolling')
  assert.ok(balanced.holdings.some(h => h.ticker === 'VN30ETF' && h.shares > 0))
  assert.ok(balanced.holdings.some(h => h.ticker === 'VNB' && h.shares > 0))
  assert.equal(balanced.bondFund, 15_000_000)
  assert.equal(computeStocksNetWorth(balanced), 120_000_000)
  assert.equal(balanced.ledger[0]?.kind, 'setup')
})

test('Ch3 Board-First: enable_sl_12 on held stock tile, savings withdraw & margin borrow on bank tile, and 1-tap continue_round', () => {
  // Find encounter where player holds stock at its own tile to test enable_sl_12
  let stockTileState: StocksRunState | null = null
  for (let i = 0; i < 60 && !stockTileState; i++) {
    let s = reduceStocksRun(
      createStocksRun(`ch3-bf-sl-${i}`, { startingCash: 120_000_000, initialDebt: 0 }),
      { type: 'select_strategy', strategyId: 'defensive' },
    )
    // Also hold VNB & FOODMART so any held stock tile triggers enable_sl_12
    s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'VNB', lots: 5, feeFree: true })
    s = reduceStocksRun(s, { type: 'buy_lots', ticker: 'FOODMART', lots: 3, feeFree: true })
    for (let step = 0; step < 10 && s.phase !== 'round_report'; step++) {
      if (s.phase === 'rolling') {
        s = reduceStocksRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        if (s.pendingEncounter.choices.some(c => c.id === 'enable_sl_12')) {
          stockTileState = s
          break
        }
        s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: 'skip' })
      }
    }
  }
  assert.ok(stockTileState && stockTileState.pendingEncounter?.ticker)
  const targetTicker = stockTileState.pendingEncounter.ticker
  const afterSl = reduceStocksRun(stockTileState, { type: 'resolve_encounter', choiceId: 'enable_sl_12' })
  assert.equal(afterSl.cash, stockTileState.cash)
  const slHolding = afterSl.holdings.find(h => h.ticker === targetTicker)
  assert.equal(slHolding?.stopLossPct, 12)
  assert.equal(slHolding?.stopLossActive, true)

  // Find bank tile with savings > 0 and eligible stocks for Margin
  const findBankTile = (seedPrefix: string) => {
    for (let i = 0; i < 60; i++) {
      let s = reduceStocksRun(
        createStocksRun(`${seedPrefix}-${i}`, { startingCash: 120_000_000, initialDebt: 0 }),
        { type: 'select_strategy', strategyId: 'defensive' },
      )
      s = reduceStocksRun(s, { type: 'deposit_savings', amount: 15_000_000 })
      for (let step = 0; step < 12 && s.phase !== 'round_report'; step++) {
        if (s.phase === 'rolling') {
          s = reduceStocksRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          if (s.pendingEncounter.kind === 'bank') return s
          s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: 'skip' })
        }
      }
    }
    return null
  }

  const bankWithdrawState = findBankTile('ch3-bf-wd')
  assert.ok(bankWithdrawState && bankWithdrawState.pendingEncounter)
  assert.ok(bankWithdrawState.pendingEncounter.choices.some(c => c.id === 'bank_withdraw_savings'))
  assert.ok(bankWithdrawState.pendingEncounter.choices.some(c => c.id === 'bank_borrow_margin'))
  const afterWd = reduceStocksRun(bankWithdrawState, { type: 'resolve_encounter', choiceId: 'bank_withdraw_savings' })
  assert.equal(afterWd.savings, 0)
  assert.equal(afterWd.cash, bankWithdrawState.cash + bankWithdrawState.savings)

  const bankMarginState = findBankTile('ch3-bf-mg')
  assert.ok(bankMarginState)
  const afterMg = reduceStocksRun(bankMarginState, { type: 'resolve_encounter', choiceId: 'bank_borrow_margin' })
  assert.equal(afterMg.marginDebt, 10_000_000)
  assert.equal(afterMg.cash, bankMarginState.cash + 10_000_000)

  // 1-tap continue_round advances round cleanly without requiring stance/note
  const settledQ1 = advanceOneFullLap(afterMg)
  assert.equal(settledQ1.phase, 'round_report')
  const q2 = reduceStocksRun(settledQ1, { type: 'continue_round' })
  assert.equal(q2.round, 2)
  assert.equal(q2.phase, 'rolling')
})

test('Chapter 3 supports custom lots and custom bank amounts across stock, gold, exchange, Q2 IPO, and bank', () => {
  const findTileEncounter = (
    prefix: string,
    opts: {
      kind: 'stock' | 'gold' | 'exchange' | 'ipo' | 'bank'
      strategyId?: 'cash_only' | 'defensive' | 'balanced'
      initialDebt?: number
      targetRound?: number
      before?: (s: StocksRunState) => StocksRunState
      predicate?: (s: StocksRunState) => boolean
    },
  ): StocksRunState => {
    for (let i = 0; i < 80; i += 1) {
      let s = createStocksRun(`${prefix}-${i}`, { startingCash: 120_000_000, initialDebt: opts.initialDebt ?? 0 })
      s = reduceStocksRun(s, { type: 'select_strategy', strategyId: opts.strategyId ?? 'balanced' })
      if (opts.before) s = opts.before(s)
      if (opts.targetRound && opts.targetRound > 1) {
        while (s.round < opts.targetRound && s.phase !== 'finished') {
          const lapDone = advanceOneFullLap(s)
          s = lapDone.phase === 'round_report' ? reduceStocksRun(lapDone, { type: 'continue_round' }) : lapDone
        }
      }
      for (let step = 0; step < 30; step += 1) {
        if (s.phase === 'rolling') {
          s = reduceStocksRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          if (s.pendingEncounter.kind === opts.kind && (!opts.predicate || opts.predicate(s))) {
            return s
          }
          s = reduceStocksRun(s, { type: 'resolve_encounter', choiceId: safeEncounterChoice(s) })
        } else if (s.phase === 'round_report') {
          s = reduceStocksRun(s, { type: 'continue_round' })
        } else {
          break
        }
      }
    }
    throw new Error(`Could not find ${opts.kind} encounter for ${prefix}`)
  }

  const sharesOf = (s: StocksRunState, ticker: string) =>
    s.holdings.find(h => h.ticker === ticker)?.shares ?? 0

  // 1. Stock tile: custom_buy (lots: 2) and custom_sell (lots: 1, 0.1% sell tax)
  const sStockBuy = findTileEncounter('ch3-cust-stk', { kind: 'stock', strategyId: 'cash_only' })
  const buyTicker = sStockBuy.pendingEncounter!.ticker!
  const buyDef = STOCK_ASSETS.find(a => a.ticker === buyTicker)!
  const buyPrice = sStockBuy.prices[buyTicker]
  const afterStockBuy = reduceStocksRun(sStockBuy, { type: 'resolve_encounter', choiceId: 'custom_buy', lots: 2 })
  assert.equal(sharesOf(afterStockBuy, buyTicker), sharesOf(sStockBuy, buyTicker) + 2 * buyDef.lotSize)
  assert.equal(afterStockBuy.cash, sStockBuy.cash - 2 * buyDef.lotSize * buyPrice)
  assert.equal(afterStockBuy.pendingEncounter, null)
  assert.equal(afterStockBuy.ledger.length, sStockBuy.ledger.length + 1)

  const sStockSell = findTileEncounter('ch3-cust-stksell', {
    kind: 'stock',
    strategyId: 'balanced',
    predicate: s => {
      const t = s.pendingEncounter?.ticker
      return Boolean(t && sharesOf(s, t) >= 100)
    },
  })
  const sellTicker = sStockSell.pendingEncounter!.ticker!
  const sellPrice = sStockSell.prices[sellTicker]
  const afterStockSell = reduceStocksRun(sStockSell, { type: 'resolve_encounter', choiceId: 'custom_sell', lots: 1 })
  const expectedSellProceeds = Math.round(100 * sellPrice * (1 - STOCKS_RATES.sellTaxPct))
  assert.equal(sharesOf(afterStockSell, sellTicker), sharesOf(sStockSell, sellTicker) - 100)
  assert.equal(afterStockSell.cash, sStockSell.cash + expectedSellProceeds)
  assert.equal(afterStockSell.ledger.length, sStockSell.ledger.length + 1)

  // 2. Gold tile: custom_buy (lots: 2 chỉ, 0% fee) then custom_sell (lots: 1 chỉ, 1.5% spread)
  const sGold = findTileEncounter('ch3-cust-gold', { kind: 'gold', strategyId: 'balanced' })
  const goldPrice = sGold.prices.GOLD
  const afterGoldBuy = reduceStocksRun(sGold, { type: 'resolve_encounter', choiceId: 'custom_buy', lots: 2 })
  assert.equal(sharesOf(afterGoldBuy, 'GOLD'), sharesOf(sGold, 'GOLD') + 2)
  assert.equal(afterGoldBuy.cash, sGold.cash - 2 * goldPrice)
  assert.equal(afterGoldBuy.ledger.length, sGold.ledger.length + 1)

  // Re-find a gold encounter starting from afterGoldBuy state
  let goldSellState = afterGoldBuy
  for (let step = 0; step < 36; step += 1) {
    if (goldSellState.phase === 'rolling') {
      goldSellState = reduceStocksRun(goldSellState, { type: 'roll_dice' })
    } else if (goldSellState.phase === 'encounter' && goldSellState.pendingEncounter) {
      if (goldSellState.pendingEncounter.kind === 'gold') break
      goldSellState = reduceStocksRun(goldSellState, { type: 'resolve_encounter', choiceId: safeEncounterChoice(goldSellState) })
    } else if (goldSellState.phase === 'round_report') {
      goldSellState = reduceStocksRun(goldSellState, { type: 'continue_round' })
    }
  }
  assert.equal(goldSellState.pendingEncounter?.kind, 'gold')
  const goldSellPrice = goldSellState.prices.GOLD
  const afterGoldSell = reduceStocksRun(goldSellState, { type: 'resolve_encounter', choiceId: 'custom_sell', lots: 1 })
  assert.equal(sharesOf(afterGoldSell, 'GOLD'), sharesOf(goldSellState, 'GOLD') - 1)
  assert.equal(afterGoldSell.cash, goldSellState.cash + Math.round(goldSellPrice * (1 - STOCKS_RATES.goldSpreadPct)))
  assert.equal(afterGoldSell.ledger.length, goldSellState.ledger.length + 1)

  // 3. Exchange tile: custom_exchange_buy VN30ETF (lots: 3)
  const sEx = findTileEncounter('ch3-cust-ex', { kind: 'exchange', strategyId: 'cash_only' })
  const etfPrice = sEx.prices.VN30ETF
  const afterEx = reduceStocksRun(sEx, { type: 'resolve_encounter', choiceId: 'custom_exchange_buy', ticker: 'VN30ETF', lots: 3 })
  assert.equal(sharesOf(afterEx, 'VN30ETF'), sharesOf(sEx, 'VN30ETF') + 300)
  assert.equal(afterEx.cash, sEx.cash - 300 * etfPrice)
  assert.equal(afterEx.ledger.length, sEx.ledger.length + 1)

  // 4. Q2 IPO tile: custom_exchange_buy SOLARX (lots: 4) sets ipoSubscribed: true
  const sIpo = findTileEncounter('ch3-cust-ipo', {
    kind: 'ipo',
    strategyId: 'cash_only',
    targetRound: 2,
    predicate: s => s.round === 2 && s.ipoAvailable && !s.ipoSubscribed,
  })
  const solarPrice = sIpo.prices.SOLARX
  const afterIpo = reduceStocksRun(sIpo, { type: 'resolve_encounter', choiceId: 'custom_exchange_buy', ticker: 'SOLARX', lots: 4 })
  assert.equal(afterIpo.ipoSubscribed, true)
  assert.equal(sharesOf(afterIpo, 'SOLARX'), sharesOf(sIpo, 'SOLARX') + 400)
  assert.equal(afterIpo.cash, sIpo.cash - 400 * solarPrice)
  assert.equal(afterIpo.ledger.length, sIpo.ledger.length + 1)

  // 5. Bank tile: custom amountVnd across bank_save, partial bank_withdraw_savings, bank_bond, bank_borrow_margin, bank_repay_margin, bank_repay
  const sBank = findTileEncounter('ch3-cust-bank-save', { kind: 'bank', strategyId: 'balanced' })
  const afterSave = reduceStocksRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_save', amountVnd: 12_000_000 })
  assert.equal(afterSave.savings, sBank.savings + 12_000_000)
  assert.equal(afterSave.cash, sBank.cash - 12_000_000)
  assert.equal(afterSave.ledger.length, sBank.ledger.length + 1)

  const sBank2 = findTileEncounter('ch3-cust-bank-wd', {
    kind: 'bank',
    strategyId: 'balanced',
    before: s => reduceStocksRun(s, { type: 'deposit_savings', amount: 15_000_000 }),
  })
  const afterWd = reduceStocksRun(sBank2, { type: 'resolve_encounter', choiceId: 'bank_withdraw_savings', amountVnd: 5_000_000 })
  assert.equal(afterWd.savings, sBank2.savings - 5_000_000)
  assert.equal(afterWd.cash, sBank2.cash + 5_000_000)
  assert.equal(afterWd.ledger.length, sBank2.ledger.length + 1)

  const sBank3 = findTileEncounter('ch3-cust-bank-bond', { kind: 'bank', strategyId: 'balanced' })
  const afterBond = reduceStocksRun(sBank3, { type: 'resolve_encounter', choiceId: 'bank_bond', amountVnd: 8_000_000 })
  assert.equal(afterBond.bondFund, sBank3.bondFund + 8_000_000)
  assert.equal(afterBond.cash, sBank3.cash - 8_000_000)
  assert.equal(afterBond.ledger.length, sBank3.ledger.length + 1)

  const sBank4 = findTileEncounter('ch3-cust-bank-mg', { kind: 'bank', strategyId: 'balanced' })
  const marginRoom = Math.max(0, computeMarginLimit(sBank4) - sBank4.marginDebt)
  assert.ok(marginRoom >= 5_000_000)
  const afterMargin = reduceStocksRun(sBank4, { type: 'resolve_encounter', choiceId: 'bank_borrow_margin', amountVnd: 5_000_000 })
  assert.equal(afterMargin.marginDebt, sBank4.marginDebt + 5_000_000)
  assert.equal(afterMargin.cash, sBank4.cash + 5_000_000)
  assert.ok(afterMargin.marginDebt <= computeMarginLimit(afterMargin))
  assert.equal(afterMargin.ledger.length, sBank4.ledger.length + 1)

  const sBank5 = findTileEncounter('ch3-cust-bank-rpmg', {
    kind: 'bank',
    strategyId: 'balanced',
    before: s => reduceStocksRun(s, { type: 'borrow_margin', amount: 10_000_000 }),
  })
  const afterRepayMargin = reduceStocksRun(sBank5, { type: 'resolve_encounter', choiceId: 'bank_repay_margin', amountVnd: 3_000_000 })
  assert.equal(afterRepayMargin.marginDebt, sBank5.marginDebt - 3_000_000)
  assert.equal(afterRepayMargin.cash, sBank5.cash - 3_000_000)
  assert.equal(afterRepayMargin.ledger.length, sBank5.ledger.length + 1)

  const sBank6 = findTileEncounter('ch3-cust-bank-rp', { kind: 'bank', strategyId: 'balanced', initialDebt: 10_000_000 })
  const afterRepayDebt = reduceStocksRun(sBank6, { type: 'resolve_encounter', choiceId: 'bank_repay', amountVnd: 4_000_000 })
  assert.equal(afterRepayDebt.debt, sBank6.debt - 4_000_000)
  assert.equal(afterRepayDebt.cash, sBank6.cash - 4_000_000)
  assert.equal(afterRepayDebt.ledger.length, sBank6.ledger.length + 1)
})
