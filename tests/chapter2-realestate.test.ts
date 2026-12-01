import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canRenovateProperty,
  computeCreditGrade,
  computeDebtRatio,
  computeEffectiveRoundMaintenance,
  computeEffectiveRoundRent,
  computeNetWorth,
  computePropertyLtv,
  computeRenovationCost,
  createRealEstateRun,
  getRealEstateCoachBrief,
  isRealEstateRunState,
  MACRO_SCRIPT,
  maxAllowedLtv,
  reduceRealEstateRun,
  REAL_ESTATE_TILES,
  WIN_GOALS,
} from '../src/game/chapter2-realestate/index.ts'

test('createRealEstateRun generates unique internal seeds and applies 100% Chapter 1 cash/debt carryover', () => {
  const auto1 = createRealEstateRun()
  const auto2 = createRealEstateRun()
  assert.ok(auto1.seed.length >= 16)
  assert.notEqual(auto1.seed, auto2.seed)

  const carry = createRealEstateRun('carry-seed', { startingCash: 62_500_000, initialDebt: 8_000_000 })
  assert.equal(carry.startingCash, 62_500_000)
  assert.equal(carry.cash, 62_500_000)
  assert.equal(carry.loans.length, 1)
  assert.equal(carry.loans[0].balance, 8_000_000)
  assert.equal(computeCreditGrade(carry.creditScore), 'D')

  const cleanCarry = createRealEstateRun('carry-clean', { startingCash: 100_000_000, initialDebt: 0 })
  assert.equal(computeCreditGrade(cleanCarry.creditScore), 'C')
})

test('same seed replays dice rolls deterministically across identical actions', () => {
  assert.equal(REAL_ESTATE_TILES.length, 18)
  const playSequence = (seed: string) => {
    let s = createRealEstateRun(seed)
    s = reduceRealEstateRun(s, { type: 'resolve_npc', choiceId: 'accept_promo' })
    s = reduceRealEstateRun(s, { type: 'roll_dice' })
    assert.ok(s.lastDice !== null && Number.isInteger(s.lastDice) && s.lastDice >= 1 && s.lastDice <= 6)
    if (s.phase === 'event') s = reduceRealEstateRun(s, { type: 'resolve_event' })
    return s
  }
  assert.deepEqual(playSequence('re-replay-2026'), playSequence('re-replay-2026'))
})

test('immediate buy and normal sell round-trip incurs ~5.6% transaction fees and avoids infinite flipping', () => {
  let state = createRealEstateRun('roundtrip-check', { startingCash: 300_000_000, initialDebt: 0 })
  state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: 'careful_skip' })
  const tile = REAL_ESTATE_TILES[1] // Đất Nền Ngõ Hẻm 120M
  state = { ...state, position: tile.id }
  const cashBefore = state.cash

  state = reduceRealEstateRun(state, { type: 'buy_property', tileId: tile.id, loanPercent: 0 })
  assert.equal(state.properties.length, 1)
  const buyPaid = cashBefore - state.cash
  assert.equal(buyPaid, Math.round(tile.basePrice! * 1.018))

  const propUid = state.properties[0].uid
  state = reduceRealEstateRun(state, { type: 'sell_property', propertyUid: propUid, fireSale: false })
  state = reduceRealEstateRun(state, { type: 'end_round' })

  assert.equal(state.properties.length, 0)
  // Round-trip net loss equals ~5.6% (1.8% buy + 3.8% sell, plus tiny net holding cost)
  assert.ok(state.cash < cashBefore - Math.round(tile.basePrice! * 0.05))
})

test('LTV caps respect legal grades and system credit, and Margin Call triggers liquidation if unresolved', () => {
  let state = createRealEstateRun('margin-call-check', { startingCash: 250_000_000, initialDebt: 0 })
  state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: 'careful_skip' })
  assert.equal(maxAllowedLtv(state, 'handwritten'), 0)
  assert.equal(maxAllowedLtv(state, 'planning_hold'), 0)
  assert.ok(maxAllowedLtv(state, 'pink_book') >= 65)

  state = { ...state, position: 5 }
  state = reduceRealEstateRun(state, { type: 'buy_property', tileId: 5, loanPercent: 70 })
  assert.equal(state.properties.length, 1)
  assert.ok(computePropertyLtv(state, state.properties[0]) >= 0.65)

  // Force price crash below 85% LTV threshold
  state = {
    ...state,
    properties: state.properties.map(p => ({ ...p, currentPrice: Math.round(p.currentPrice * 0.6) })),
  }
  assert.ok(computePropertyLtv(state, state.properties[0]) >= 0.85)

  state = reduceRealEstateRun(state, { type: 'end_round' })
  assert.ok(state.marginCall, 'Margin call should trigger at LTV >= 85%')
  const scoreAtCall = state.creditScore

  // Ignore deadline in next round (resolve Tuấn Sốt NPC then end round) -> forced liquidation (-25%, -30 score)
  state = reduceRealEstateRun(state, { type: 'next_round' })
  if (state.phase === 'intro_npc' && state.pendingNpc) {
    state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: state.pendingNpc.choices[0].id })
  }
  state = reduceRealEstateRun(state, { type: 'end_round' })
  assert.equal(state.properties.length, 0)
  assert.ok(state.creditScore <= scoreAtCall - 25)
})

test('Pro AI Coach analyzes Real Estate state without leaking internal seed and flags risky LTV', () => {
  let state = createRealEstateRun('secret-re-seed-777', { startingCash: 100_000_000, initialDebt: 90_000_000 })
  state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: 'careful_skip' })
  const brief = getRealEstateCoachBrief(state)
  assert.equal(brief.severity, 'warning')
  assert.ok(!JSON.stringify(brief).includes('secret-re-seed-777'))
})

test('full 8-round playthrough reaches Sunrise Mini-Boss (V4) and Boss 4 Waves (V8) cleanly', () => {
  const playFull = (seed: string, aggressive: boolean) => {
    let state = createRealEstateRun(seed, { startingCash: 90_000_000, initialDebt: 0 })
    while (state.phase !== 'finished') {
      if (state.phase === 'intro_npc' && state.pendingNpc) {
        state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: state.pendingNpc.choices[0].id })
      } else if (state.phase === 'sunrise_miniboss') {
        state = reduceRealEstateRun(state, { type: 'resolve_sunrise', choiceId: aggressive ? 'buy_2' : 'inspect_then_buy' })
      } else if (state.phase === 'event') {
        state = reduceRealEstateRun(state, { type: 'resolve_event' })
      } else if (state.phase === 'boss_wave' && state.bossWave) {
        if (state.bossWave.wave === 1) state = reduceRealEstateRun(state, { type: 'resolve_boss_wave', choiceId: aggressive ? 'endure' : 'repay_half' })
        else if (state.bossWave.wave === 2) state = reduceRealEstateRun(state, { type: 'resolve_boss_wave', choiceId: aggressive ? 'endure' : 'pay_debt' })
        else if (state.bossWave.wave === 3) state = reduceRealEstateRun(state, { type: 'resolve_boss_wave', choiceId: 'hold_steady' })
        else {
          for (const lot of [...(state.bossWave.foreclosureLots ?? [])]) {
            if (!aggressive && state.cash >= lot.auctionPrice) {
              state = reduceRealEstateRun(state, { type: 'resolve_boss_wave', choiceId: 'buy_lot', lotId: lot.id })
            }
          }
          state = reduceRealEstateRun(state, { type: 'resolve_boss_wave', choiceId: 'finish_boss' })
        }
      } else if (state.phase === 'round_report') {
        state = reduceRealEstateRun(state, { type: 'next_round' })
      } else if (state.phase === 'playing') {
        if (!state.rolledThisRound) {
          state = reduceRealEstateRun(state, { type: 'roll_dice' })
        } else {
          // Buy on peak vs early accumulation heuristic for test simulation
          const tile = REAL_ESTATE_TILES[state.position]
          if (!aggressive && state.round >= 5 && state.round <= 6 && state.properties.length > 0 && state.actionsLeft > 0) {
            state = reduceRealEstateRun(state, { type: 'sell_property', propertyUid: state.properties[0].uid, fireSale: false })
          } else if (tile.kind === 'property' && state.actionsLeft > 0 && state.round <= 4) {
            const afterBuy = reduceRealEstateRun(state, { type: 'buy_property', tileId: tile.id, loanPercent: aggressive ? 70 : 60 })
            state = afterBuy
          }
          state = reduceRealEstateRun(state, { type: 'end_round' })
        }
      }
    }
    return state
  }

  const strategic = playFull('boss-check-2026', false)
  assert.equal(strategic.phase, 'finished')
  assert.equal(strategic.reports.length, 8)
  assert.equal(strategic.hpiHistory.length, 8)
  assert.ok(isRealEstateRunState(strategic))
  assert.ok(['won', 'failed', 'bankrupt'].includes(strategic.outcome ?? ''))

  // 100-seed invariant & balance check
  let positiveNwCount = 0
  let wonCount = 0
  for (let i = 0; i < 100; i++) {
    const run = playFull(`re-sim-${i}`, false)
    assert.ok(Number.isSafeInteger(run.cash) && run.cash >= 0)
    assert.ok(Number.isSafeInteger(computeNetWorth(run)))
    assert.ok(Number.isFinite(computeDebtRatio(run)))
    assert.equal(run.reports.length, 8)
    if (computeNetWorth(run) > 0) positiveNwCount++
    if (run.outcome === 'won') wonCount++
  }
  assert.ok(positiveNwCount >= 50, `Expected majority survivable runs, got ${positiveNwCount}/100`)
  assert.ok(wonCount > 0, `Expected strategic simulation to win some seeds, got ${wonCount}/100`)
  assert.equal(WIN_GOALS.minNetWorth, 260_000_000)
  assert.equal(WIN_GOALS.minProperties, 2)
})

test('property renovation supports Level 1 and Level 2 with 1-per-round cap and excludes land', () => {
  let state = createRealEstateRun('reno-test-2026', { startingCash: 600_000_000, initialDebt: 0 })
  state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: 'careful_skip' })

  // Buy land tile 1 -> cannot renovate
  state = { ...state, position: 1, actionsLeft: 5 }
  state = reduceRealEstateRun(state, { type: 'buy_property', tileId: 1, loanPercent: 0 })
  const landProp = state.properties[0]
  assert.equal(canRenovateProperty(state, landProp), false)
  const afterLandRenoAttempt = reduceRealEstateRun(state, { type: 'renovate_property', propertyUid: landProp.uid })
  assert.equal(afterLandRenoAttempt, state)

  // Buy apartment tile 5 (160M, 120 bps rent, 22 bps maint)
  state = { ...state, position: 5 }
  state = reduceRealEstateRun(state, { type: 'buy_property', tileId: 5, loanPercent: 0 })
  let apt = state.properties[1]
  assert.equal(canRenovateProperty(state, apt), true)
  const cost1 = computeRenovationCost(apt)
  assert.equal(cost1, 24_000_000)

  const cashBeforeR1 = state.cash
  const actionsBeforeR1 = state.actionsLeft
  state = reduceRealEstateRun(state, { type: 'renovate_property', propertyUid: apt.uid })
  apt = state.properties[1]
  assert.equal(apt.renovationLevel, 1)
  assert.equal(apt.lastRenovatedRound, 1)
  assert.equal(apt.currentPrice, 176_000_000)
  assert.equal(state.cash, cashBeforeR1 - cost1)
  assert.equal(state.actionsLeft, actionsBeforeR1 - 1)
  // Short-term R1 liq 100 (>= 60): 1.25x reno * 1.20x short-term
  assert.equal(computeEffectiveRoundRent(state, apt), Math.round(176_000_000 * 0.012 * 1.25 * 1.20))
  // 1-level-per-round cap blocks immediate Level 2 in same round
  assert.equal(canRenovateProperty(state, apt), false)

  // Advance to Round 2 for Level 2 upgrade
  state = reduceRealEstateRun(state, { type: 'end_round' })
  state = reduceRealEstateRun(state, { type: 'next_round' })
  if (state.phase === 'intro_npc' && state.pendingNpc) {
    state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: state.pendingNpc.choices[0].id })
  }
  apt = state.properties[1]
  const priceBeforeR2 = apt.currentPrice
  const cost2 = computeRenovationCost(apt)
  assert.equal(cost2, Math.max(10_000_000, Math.round(priceBeforeR2 * 0.20)))
  assert.equal(canRenovateProperty(state, apt), true)

  state = reduceRealEstateRun(state, { type: 'renovate_property', propertyUid: apt.uid })
  apt = state.properties[1]
  assert.equal(apt.renovationLevel, 2)
  assert.equal(apt.currentPrice, Math.round(priceBeforeR2 * (1.18 / 1.10)))
  assert.equal(computeEffectiveRoundMaintenance(apt), Math.round(apt.currentPrice * (apt.maintenanceBps / 10_000) * 1.15))
  assert.equal(canRenovateProperty(state, apt), false)
})

test('short-term vs long-term lease scales with liquidity, enforces 2-round lock, and charges break penalty on early sale', () => {
  let state = createRealEstateRun('lease-test-2026', { startingCash: 600_000_000, initialDebt: 0 })
  state = reduceRealEstateRun(state, { type: 'resolve_npc', choiceId: 'careful_skip' })
  state = { ...state, position: 16, actionsLeft: 4 }
  state = reduceRealEstateRun(state, { type: 'buy_property', tileId: 16, loanPercent: 0 }) // Kho Xưởng B (330M, 185 bps)

  let prop = state.properties[0]
  assert.equal(prop.leaseMode, 'short_term')
  assert.equal(computeEffectiveRoundRent(state, prop), Math.round(prop.currentPrice * 0.0185 * 1.20))

  // Check short-term drops to 0.55x under V7 storm liquidity (< 45%)
  const stormShortState = { ...state, round: 7, macro: { ...MACRO_SCRIPT[6] } }
  assert.equal(computeEffectiveRoundRent(stormShortState, prop), Math.round(prop.currentPrice * 0.0185 * 0.55))

  // Switch to long_term without consuming action points; locks for 2 rounds (until R3)
  const actionsBefore = state.actionsLeft
  state = reduceRealEstateRun(state, { type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'long_term' })
  prop = state.properties[0]
  assert.equal(state.actionsLeft, actionsBefore)
  assert.equal(prop.leaseMode, 'long_term')
  assert.equal(prop.leaseLockedUntilRound, 3)

  // Long-term holds steady 0.95x in V7 storm (no 0.55x vacancy crash)
  const stormLongState = { ...state, round: 7, macro: { ...MACRO_SCRIPT[6] } }
  assert.equal(computeEffectiveRoundRent(stormLongState, prop), Math.round(prop.currentPrice * 0.0185 * 0.95))

  // Cannot revert to short_term while round < leaseLockedUntilRound (e.g. R2 < 3)
  const lockedR2 = { ...state, round: 2 }
  assert.equal(reduceRealEstateRun(lockedR2, { type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'short_term' }), lockedR2)

  // Early sale while locked subtracts 1-round rent break penalty
  const expectedPenalty = computeEffectiveRoundRent(state, prop)
  const gross = Math.round((prop.currentPrice * state.macro.marketLiquidityPct) / 100)
  const sellFee = Math.round(gross * 0.038)
  const tax = Math.round(Math.max(0, gross - sellFee - prop.purchasePrice) * 0.12)
  const afterEarlySale = reduceRealEstateRun(state, { type: 'sell_property', propertyUid: prop.uid, fireSale: false })
  assert.equal(afterEarlySale.pendingSales.length, 1)
  assert.equal(afterEarlySale.pendingSales[0].netProceeds, Math.max(0, gross - sellFee - tax - expectedPenalty))

  // Can revert to short_term once round >= leaseLockedUntilRound
  const unlockedR3 = { ...state, round: 3 }
  const reverted = reduceRealEstateRun(unlockedR3, { type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'short_term' })
  assert.equal(reverted.properties[0].leaseMode, 'short_term')
  assert.equal(reverted.properties[0].leaseLockedUntilRound, 0)

  // Coach recommends long-term in Round 5+ when still on short-term
  const r5Coach = getRealEstateCoachBrief({
    ...unlockedR3,
    round: 5,
    properties: [{ ...reverted.properties[0], leaseMode: 'short_term' }],
  })
  assert.ok(r5Coach.bullets.some(b => b.includes('Dài hạn')))
})
