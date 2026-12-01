import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computePortfolioValue,
  computeStocksNetWorth,
  countActiveOrders,
  createStocksRun,
  getStocksCoachBrief,
  isStocksRunState,
  reduceStocksRun,
  STOCK_ROUND_SCRIPTS,
  STOCK_TILES,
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

test('board has 18 tiles, auto-random seeds differ, explicit seeds replay identically, and 100% Ch2 carryover applies', () => {
  assert.equal(STOCK_TILES.length, 18)
  assert.equal(STOCKS_WIN_GOALS.totalRounds, 6)

  const autoA = createStocksRun()
  const autoB = createStocksRun()
  assert.ok(autoA.seed.length > 0 && autoB.seed.length > 0)
  assert.notEqual(autoA.seed, autoB.seed)

  const carry = createStocksRun('carry-seed', { startingCash: 15_000_000, initialDebt: 6_500_000 })
  assert.equal(carry.startingCash, 15_000_000)
  assert.equal(carry.cash, 15_000_000)
  assert.equal(carry.initialDebt, 6_500_000)
  assert.equal(carry.debt, 6_500_000)
  assert.equal(isStocksRunState(carry), true)

  const zeroCarry = createStocksRun('zero-cash', { startingCash: 0, initialDebt: 10_000_000 })
  assert.equal(zeroCarry.cash, 0)
  assert.equal(zeroCarry.debt, 10_000_000)

  let repA = createStocksRun('deterministic-replay', { startingCash: 120_000_000, initialDebt: 0 })
  let repB = createStocksRun('deterministic-replay', { startingCash: 120_000_000, initialDebt: 0 })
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

test('one round equals one full lap passing START across the 18-tile board', () => {
  let state = createStocksRun('lap-rule-seed', { startingCash: 120_000_000, initialDebt: 0 })
  let stepsAccumulated = 0
  let rolls = 0

  while (state.phase !== 'round_report') {
    const prevPos = state.position
    state = reduceStocksRun(state, { type: 'roll_dice' })
    rolls += 1
    assert.ok(state.lastDice !== null && state.lastDice >= 1 && state.lastDice <= 6)
    stepsAccumulated += state.lastDice
    if (prevPos + state.lastDice < 18) {
      assert.equal(state.round, 1)
      assert.notEqual(state.phase, 'round_report')
      assert.equal(state.position, prevPos + state.lastDice)
    } else {
      assert.equal(state.phase, 'round_report')
      assert.equal(state.position, (prevPos + state.lastDice) % 18)
    }
    if (state.phase === 'encounter') {
      state = reduceStocksRun(state, { type: 'resolve_encounter', choiceId: safeEncounterChoice(state) })
    }
  }

  assert.ok(rolls >= 3, 'Must take at least 3 rolls of 1..6 to pass 18 tiles')
  assert.ok(stepsAccumulated >= 18, 'Full lap must cover at least 18 tiles')
  assert.equal(state.reports.length, 1)

  const round2 = reduceStocksRun(state, { type: 'continue_round' })
  assert.equal(round2.round, 2)
  assert.equal(round2.phase, 'rolling')
  assert.equal(round2.turnsInRound, 0)
  assert.equal(round2.ipoAvailable, true)
})

test('trading fees (0% vs 0.25%), Round-2 SOLARX IPO unlock, savings interest, and cash dividends', () => {
  const s0 = createStocksRun('trade-fees', { startingCash: 120_000_000, initialDebt: 0 })

  // Off-tile vs feeFree VNB buy (28,000 VND/cp)
  const feeBuy = reduceStocksRun(s0, { type: 'buy_asset', ticker: 'VNB', amountVnd: 28_000_000, feeFree: false })
  const freeBuy = reduceStocksRun(s0, { type: 'buy_asset', ticker: 'VNB', amountVnd: 28_000_000, feeFree: true })
  const freeHolding = freeBuy.holdings.find(h => h.ticker === 'VNB')!
  assert.equal(freeHolding.shares, 1000)
  assert.equal(freeBuy.cash, 120_000_000 - 28_000_000)
  assert.ok(feeBuy.cash > freeBuy.cash || feeBuy.holdings[0]!.shares < freeHolding.shares)
  const feeHolding = feeBuy.holdings.find(h => h.ticker === 'VNB')!
  const expectedFee = Math.round(feeHolding.shares * 28_000 * 0.0025)
  assert.equal(feeBuy.cash, 120_000_000 - (feeHolding.shares * 28_000 + expectedFee))

  // Off-tile 50% sell incurs 0.25% fee
  const soldHalf = reduceStocksRun(freeBuy, { type: 'sell_asset', ticker: 'VNB', shareRatio: 0.5, feeFree: false })
  assert.equal(soldHalf.holdings[0]!.shares, 500)
  assert.equal(soldHalf.cash, freeBuy.cash + 14_000_000 - Math.round(14_000_000 * 0.0025))

  // SOLARX cannot be bought/subscribed in Round 1
  const blockedIpo = reduceStocksRun(s0, { type: 'subscribe_ipo', amountVnd: 20_000_000 })
  assert.equal(blockedIpo, s0)
  const blockedSolarBuy = reduceStocksRun(s0, { type: 'buy_asset', ticker: 'SOLARX', amountVnd: 20_000_000, feeFree: true })
  assert.equal(blockedSolarBuy, s0)

  // Deposit savings & buy POWERGRID (6% dividend), finish Round 1 -> verify dividend & 1% savings interest
  let s1 = reduceStocksRun(s0, { type: 'deposit_savings', amount: 20_000_000 })
  assert.equal(s1.savings, 20_000_000)
  s1 = reduceStocksRun(s1, { type: 'buy_asset', ticker: 'POWERGRID', amountVnd: 48_000_000, feeFree: true })
  s1 = advanceOneFullLap(s1)
  assert.equal(s1.phase, 'round_report')
  assert.ok(s1.lastRoundReport)
  assert.equal(s1.lastRoundReport!.savingsInterest, 200_000)
  assert.ok(s1.lastRoundReport!.dividendIncome > 0)

  // Advance to Round 2 -> IPO SOLARX unlocks at 20,000 VND with 0% fee
  const s2 = reduceStocksRun(s1, { type: 'continue_round' })
  assert.equal(s2.round, 2)
  assert.equal(s2.ipoAvailable, true)
  const afterIpo = reduceStocksRun(s2, { type: 'subscribe_ipo', amountVnd: 20_000_000 })
  assert.equal(afterIpo.ipoSubscribed, true)
  assert.equal(afterIpo.holdings.find(h => h.ticker === 'SOLARX')?.shares, 1000)
  assert.equal(afterIpo.cash, s2.cash - 20_000_000)
})

test('clue gathering on report/regulator tiles and BYTEVN R3 & LANDCO R4 crashes', () => {
  // Find a seed whose very first roll lands on tile 4 (Báo Cáo Tài Chính)
  let reportLandingState: StocksRunState | null = null
  for (let i = 0; i < 60; i++) {
    const candidate = reduceStocksRun(createStocksRun(`clue-${i}`), { type: 'roll_dice' })
    if (candidate.position === 4) {
      reportLandingState = candidate
      break
    }
  }
  assert.ok(reportLandingState, 'Expected a seed rolling 4 onto tile 4')
  const startCash = reportLandingState.cash
  const resolvedClue = reduceStocksRun(reportLandingState, { type: 'resolve_encounter', choiceId: 'save_clue' })
  assert.equal(resolvedClue.clues.length, 1)
  assert.ok(resolvedClue.clues[0]!.includes('LANDCO'))
  assert.equal(resolvedClue.cash, startCash + 2_000_000)

  // Verify BYTEVN drops deeply in Round 3 (-46%) and LANDCO drops deeply in Round 4 (-42%)
  let sim = createStocksRun('crash-verify', { startingCash: 120_000_000, initialDebt: 0 })
  sim = reduceStocksRun(sim, { type: 'buy_asset', ticker: 'BYTEVN', amountVnd: 15_000_000, feeFree: true })
  sim = reduceStocksRun(sim, { type: 'buy_asset', ticker: 'LANDCO', amountVnd: 22_000_000, feeFree: true })

  // Complete R1 & R2
  sim = reduceStocksRun(advanceOneFullLap(sim), { type: 'continue_round' })
  sim = reduceStocksRun(advanceOneFullLap(sim), { type: 'continue_round' })
  assert.equal(sim.round, 3)
  const byteBeforeR3 = sim.prices.BYTEVN
  sim = advanceOneFullLap(sim)
  assert.equal(STOCK_ROUND_SCRIPTS[2]!.returnsPct.BYTEVN, -46)
  assert.ok(sim.prices.BYTEVN < byteBeforeR3 * 0.65, 'BYTEVN must plunge in Round 3')

  sim = reduceStocksRun(sim, { type: 'continue_round' })
  assert.equal(sim.round, 4)
  const landBeforeR4 = sim.prices.LANDCO
  sim = advanceOneFullLap(sim)
  assert.equal(STOCK_ROUND_SCRIPTS[3]!.returnsPct.LANDCO, -42)
  assert.ok(sim.prices.LANDCO < landBeforeR4 * 0.65, 'LANDCO must plunge in Round 4')
})

test('max 3 conditional orders, Stop-Loss caps Black Monday loss at -12%, and Take-Profit locks +25% gains', () => {
  let s = createStocksRun('orders-verify', { startingCash: 160_000_000, initialDebt: 0 })
  s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'TECHNOVA', amountVnd: 30_000_000, feeFree: true })
  s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'VNB', amountVnd: 30_000_000, feeFree: true })
  s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'FOODMART', amountVnd: 30_000_000, feeFree: true })
  s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'POWERGRID', amountVnd: 30_000_000, feeFree: true })

  s = reduceStocksRun(s, { type: 'toggle_order', ticker: 'TECHNOVA', orderType: 'take_profit' })
  s = reduceStocksRun(s, { type: 'toggle_order', ticker: 'VNB', orderType: 'stop_loss' })
  s = reduceStocksRun(s, { type: 'toggle_order', ticker: 'FOODMART', orderType: 'stop_loss' })
  assert.equal(countActiveOrders(s), 3)

  // 4th conditional order blocked by cap 3
  const blockedOrder = reduceStocksRun(s, { type: 'toggle_order', ticker: 'POWERGRID', orderType: 'stop_loss' })
  assert.equal(blockedOrder, s)
  assert.equal(countActiveOrders(blockedOrder), 3)

  // Advance through R1 -> R2: TECHNOVA rallies +16% then +26% -> Take-Profit triggers
  s = reduceStocksRun(advanceOneFullLap(s), { type: 'continue_round' })
  s = advanceOneFullLap(s)
  assert.ok(
    s.lastRoundReport!.triggeredOrders.some(msg => msg.includes('Chốt lời TECHNOVA')),
    'Expected Take-Profit (+25%) to trigger on TECHNOVA by Round 2',
  )
  assert.equal(s.holdings.some(h => h.ticker === 'TECHNOVA'), false)

  // Advance to Round 5, buy TECHNOVA cleanly, enable Stop-Loss, keep GOLD + POWERGRID + FOODMART -> Black Monday R6
  s = reduceStocksRun(s, { type: 'continue_round' }) // R3
  s = reduceStocksRun(advanceOneFullLap(s), { type: 'continue_round' }) // R4
  s = reduceStocksRun(advanceOneFullLap(s), { type: 'continue_round' }) // R5
  assert.equal(s.round, 5)
  s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'TECHNOVA', amountVnd: 40_000_000, feeFree: true })
  const coachPartialOrders = getStocksCoachBrief(s)
  assert.equal(coachPartialOrders.severity, 'caution')
  assert.ok(coachPartialOrders.bullets.some(b => b.includes('Cắt Lỗ')))
  assert.equal(JSON.stringify(coachPartialOrders).includes(s.seed), false)

  // With 0 active orders in Round 5, coach escalates to 'warning'
  let noOrderState = reduceStocksRun(s, { type: 'toggle_order', ticker: 'VNB', orderType: 'stop_loss' })
  noOrderState = reduceStocksRun(noOrderState, { type: 'toggle_order', ticker: 'FOODMART', orderType: 'stop_loss' })
  assert.equal(getStocksCoachBrief(noOrderState).severity, 'warning')

  s = reduceStocksRun(s, { type: 'toggle_order', ticker: 'TECHNOVA', orderType: 'stop_loss' })
  s = reduceStocksRun(advanceOneFullLap(s), { type: 'continue_round' }) // Enter R6
  assert.equal(s.round, 6)
  const techSharesBeforeCrash = s.holdings.find(h => h.ticker === 'TECHNOVA')?.shares ?? 0
  const techPriceBeforeCrash = s.prices.TECHNOVA
  assert.ok(techSharesBeforeCrash > 0)

  s = advanceOneFullLap(s) // R6 Black Monday settles
  assert.ok(
    s.lastRoundReport!.triggeredOrders.some(msg => msg.includes('Cắt lỗ TECHNOVA')),
    'Stop-Loss (-12%) must fire on TECHNOVA during Round 6 Black Monday',
  )
  const expectedFloorPrice = Math.round(techPriceBeforeCrash * 0.88)
  assert.ok(s.lastRoundReport!.triggeredOrders.some(msg => msg.includes((expectedFloorPrice / 1000).toFixed(1))))
  // Defensive holdings stayed intact through Black Monday
  assert.ok(s.holdings.some(h => h.ticker === 'VNB' && h.shares > 0))
  assert.ok(s.holdings.some(h => h.ticker === 'FOODMART' && h.shares > 0))
})

test('100-seed 6-round simulation verifies invariants and disciplined diversified play beats trap/passive play', () => {
  const act = (state: StocksRunState, action: StocksAction) => reduceStocksRun(state, action)

  const runStrategy = (seed: string, mode: 'disciplined' | 'trap'): StocksRunState => {
    let s = createStocksRun(seed, { startingCash: 120_000_000, initialDebt: 0 })

    if (mode === 'disciplined') {
      s = act(s, { type: 'buy_asset', ticker: 'POWERGRID', amountVnd: 32_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'VNB', amountVnd: 28_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'TECHNOVA', amountVnd: 40_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'FOODMART', amountVnd: 15_000_000, feeFree: true })
    } else {
      s = act(s, { type: 'buy_asset', ticker: 'BYTEVN', amountVnd: 60_000_000, feeFree: true })
      s = act(s, { type: 'buy_asset', ticker: 'LANDCO', amountVnd: 40_000_000, feeFree: true })
    }

    for (let r = 1; r <= 6; r++) {
      if (mode === 'disciplined') {
        if (r === 2 && s.ipoAvailable && !s.ipoSubscribed && s.cash >= 20_000_000) {
          s = act(s, { type: 'subscribe_ipo', amountVnd: 20_000_000 })
        }
        if (r === 5) {
          // Lock profits on part of TechNova & move cash to Gold defensive + turn on Stop-Loss
          if (s.holdings.some(h => h.ticker === 'TECHNOVA' && h.shares > 0)) {
            s = act(s, { type: 'sell_asset', ticker: 'TECHNOVA', shareRatio: 0.5, feeFree: true })
          }
          if (s.cash >= 24_000_000) {
            s = act(s, { type: 'buy_asset', ticker: 'GOLD', amountVnd: Math.floor(s.cash * 0.75), feeFree: true })
          }
          const techHeld = s.holdings.find(h => h.ticker === 'TECHNOVA' && h.shares > 0)
          if (techHeld && !techHeld.stopLossActive && countActiveOrders(s) < 3) {
            s = act(s, { type: 'toggle_order', ticker: 'TECHNOVA', orderType: 'stop_loss' })
          }
        }
      }

      s = advanceOneFullLap(s)
      assert.equal(s.phase, 'round_report')
      s = act(s, { type: 'continue_round' })
    }

    assert.equal(s.phase, 'finished')
    return s
  }

  let disciplinedWins = 0
  let disciplinedTotalNw = 0
  let trapTotalNw = 0

  for (let i = 0; i < 100; i++) {
    const seed = `ch3-sim-${i}`
    const dEnd = runStrategy(seed, 'disciplined')
    const tEnd = runStrategy(seed, 'trap')

    const dNw = computeStocksNetWorth(dEnd)
    const tNw = computeStocksNetWorth(tEnd)
    assert.ok(Number.isFinite(dNw) && Number.isFinite(tNw))
    assert.ok(dEnd.cash >= 0 && tEnd.cash >= 0)
    assert.equal(computePortfolioValue(dEnd) + dEnd.cash + dEnd.savings - dEnd.debt, dNw)

    if (dEnd.outcome === 'won') disciplinedWins += 1
    disciplinedTotalNw += dNw
    trapTotalNw += tNw
  }

  assert.ok(disciplinedWins >= 60, `Expected >= 60/100 wins for disciplined strategy, got ${disciplinedWins}`)
  assert.ok(
    disciplinedTotalNw > trapTotalNw * 1.4,
    `Disciplined avg NW (${Math.round(disciplinedTotalNw / 100)}) should strongly beat trap avg NW (${Math.round(trapTotalNw / 100)})`,
  )
})

test('all Chapter 3 encounter kinds provide pre-decision facts, >=2 choices with impactChips, and balanced ledger', () => {
  const seenKinds = new Set<string>()

  for (let i = 0; i < 32; i++) {
    let s = createStocksRun(`ch3-cov-${i}`, { startingCash: 120_000_000, initialDebt: 0 })
    if (i % 2 === 0) {
      s = reduceStocksRun(s, { type: 'buy_asset', ticker: 'VNB', amountVnd: 20_000_000, feeFree: true })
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
        s = reduceStocksRun(s, { type: 'continue_round' })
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
    let s = createStocksRun(`ch3-obl-${i}`, { startingCash: 100_000_000, initialDebt: 0 })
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
