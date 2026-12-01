import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCreditGrade,
  computeDebtRatio,
  computeNetWorth,
  computePropertyLtv,
  createRealEstateRun,
  getRealEstateCoachBrief,
  isRealEstateRunState,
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
  const playSequence = (seed: string) => {
    let s = createRealEstateRun(seed)
    s = reduceRealEstateRun(s, { type: 'resolve_npc', choiceId: 'accept_promo' })
    s = reduceRealEstateRun(s, { type: 'roll_dice' })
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
