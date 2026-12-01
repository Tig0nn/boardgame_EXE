import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COFFEE_MODELS,
  COFFEE_TILES,
  COFFEE_WIN_GOALS,
  computeNetCash,
  computeProjectedMonthPnl,
  createCoffeeRun,
  getCoffeeCoachBrief,
  isCoffeeRunState,
  reduceCoffeeRun,
} from '../src/game/chapter2-coffee/index.ts'

test('createCoffeeRun generates unique internal seeds and preserves 100% Chapter 1 carryover', () => {
  assert.equal(COFFEE_TILES.length, 18)
  const r1 = createCoffeeRun()
  const r2 = createCoffeeRun()
  assert.ok(r1.seed.length >= 16)
  assert.notEqual(r1.seed, r2.seed)

  const carry = createCoffeeRun('coffee-carry', { startingCash: 74_500_000, initialDebt: 6_000_000 })
  assert.equal(carry.startingCash, 74_500_000)
  assert.equal(carry.cash, 74_500_000)
  assert.equal(carry.debt, 6_000_000)
  assert.equal(computeNetCash(carry), 68_500_000)
  assert.equal(carry.phase, 'setup')
})

test('same seed replays dice rolls deterministically across identical actions', () => {
  const playSample = (seed: string) => {
    let s = createCoffeeRun(seed, { startingCash: 90_000_000, initialDebt: 0 })
    s = reduceCoffeeRun(s, { type: 'select_model', modelId: 'alley' })
    s = reduceCoffeeRun(s, { type: 'roll_dice' })
    if (s.phase === 'encounter' && s.pendingEncounter) {
      s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: s.pendingEncounter.choices[0].id })
    }
    return s
  }
  assert.deepEqual(playSample('coffee-replay-2026'), playSample('coffee-replay-2026'))
})

test('1 Month equals 1 full lap around 18 tiles passing START (not 1 roll per month)', () => {
  let state = createCoffeeRun('lap-rule-2026', { startingCash: 90_000_000, initialDebt: 0 })
  state = reduceCoffeeRun(state, { type: 'select_model', modelId: 'cart' })
  assert.equal(state.month, 1)

  let rollsInMonth1 = 0
  while (state.phase !== 'month_report' && rollsInMonth1 < 20) {
    assert.equal(state.month, 1)
    state = reduceCoffeeRun(state, { type: 'roll_dice' })
    rollsInMonth1 += 1
    assert.ok(state.lastDice !== null && state.lastDice >= 1 && state.lastDice <= 6)
    if (state.phase === 'encounter' && state.pendingEncounter) {
      state = reduceCoffeeRun(state, { type: 'resolve_encounter', choiceId: 'skip' })
    }
  }
  assert.ok(rollsInMonth1 >= 3, `Expected at least 3 rolls (18 tiles / max 6), got ${rollsInMonth1}`)
  assert.equal(state.phase, 'month_report')
  assert.equal(state.reports.length, 1)

  state = reduceCoffeeRun(state, { type: 'continue_month' })
  assert.equal(state.month, 2)
  assert.equal(state.phase, 'rolling')
})

test('monthly P&L deducts stock, charges stockout rating penalty when empty, and Pro Coach never leaks seed', () => {
  let state = createCoffeeRun('secret-coffee-seed-999', { startingCash: 90_000_000, initialDebt: 0 })
  state = reduceCoffeeRun(state, { type: 'select_model', modelId: 'alley' })
  // Simulate dangerously low stock before completing Month 1
  state = { ...state, stockCups: 200, position: 17 }
  const projected = computeProjectedMonthPnl(state)
  assert.ok(projected.missedCups > 0)

  const brief = getCoffeeCoachBrief(state)
  assert.ok(!JSON.stringify(brief).includes('secret-coffee-seed-999'))
  assert.ok(brief.bullets.some(b => b.includes('Kho')))

  const ratingBefore = state.rating
  state = reduceCoffeeRun(state, { type: 'roll_dice' }) // from pos 17 + 1..6 -> guaranteed >= 18 (passes START)
  assert.equal(state.phase, 'month_report')
  assert.equal(state.lastMonthReport?.cupsSold, 200)
  assert.equal(state.stockCups, 0)
  assert.equal(state.rating, Number((ratingBefore - 0.25).toFixed(2)))
})

test('100-seed 6-month Coffee Shop simulation rewards active stock/upgrade play vs passive neglect', () => {
  const simulate = (seed: string, modelId: 'cart' | 'alley' | 'street', active: boolean) => {
    let s = createCoffeeRun(seed, { startingCash: 90_000_000, initialDebt: 0 })
    s = reduceCoffeeRun(s, { type: 'select_model', modelId })

    while (s.phase !== 'finished') {
      if (s.phase === 'rolling') {
        if (active && s.stockCups < 900 && s.cash >= 6_000_000) {
          s = reduceCoffeeRun(s, { type: 'buy_supply_pack', cups: 950, cost: 6_000_000 })
        }
        s = reduceCoffeeRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        const enc = s.pendingEncounter
        let chosen = enc.choices.at(-1)!.id
        if (active) {
          const affordable = enc.choices.find(c => {
            if (c.id === 'skip' || c.id === 'bank_loan') return false
            if (c.id === 'accept_group' && s.stockCups < 120) return false
            if (c.id === 'small_group' && s.stockCups < 50) return false
            if (c.id === 'bank_save' && s.cash < 30_000_000) return false
            if (c.id === 'pack_bulk' && s.stockCups > 1_200) return false
            if (c.id === 'pack_small' && s.stockCups > 1_200) return false
            return (c.cost ?? 0) <= s.cash
          })
          if (affordable) chosen = affordable.id
        } else {
          const mandatory = enc.choices.find(c => c.id === 'pay_tax')
          chosen = mandatory ? mandatory.id : enc.choices.at(-1)!.id
        }
        s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: chosen })
      } else if (s.phase === 'month_report') {
        s = reduceCoffeeRun(s, { type: 'continue_month' })
      }
    }
    return s
  }

  let activeWins = 0
  let passiveWins = 0
  for (let i = 0; i < 100; i++) {
    const model = COFFEE_MODELS[i % COFFEE_MODELS.length].id
    const activeRun = simulate(`cf-act-${i}`, model, true)
    assert.ok(isCoffeeRunState(activeRun))
    assert.equal(activeRun.reports.length, 6)
    assert.ok(Number.isSafeInteger(activeRun.cash) && activeRun.cash >= 0)
    if (activeRun.outcome === 'won') activeWins += 1

    const passiveRun = simulate(`cf-pas-${i}`, model, false)
    if (passiveRun.outcome === 'won') passiveWins += 1
  }

  assert.equal(COFFEE_WIN_GOALS.minNetCash, 120_000_000)
  assert.ok(activeWins >= 50, `Expected active play to win >= 50/100 seeds, got ${activeWins}/100`)
  assert.ok(activeWins > passiveWins, `Expected active play (${activeWins}) to outperform passive neglect (${passiveWins})`)
})
