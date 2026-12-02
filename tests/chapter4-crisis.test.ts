import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCrisisDebtRatio,
  computeCrisisGoalNetWorth,
  computeCrisisLiquidationCash,
  computeCrisisNetWorth,
  createCrisisRun,
  CRISIS_RATES,
  CRISIS_TILES,
  isCrisisRunState,
  reduceCrisisRun,
  type CrisisRunState,
} from '../src/game/chapter4-crisis/index.ts'

function findCrisisEncounter(
  prefix: string,
  kind: NonNullable<CrisisRunState['pendingEncounter']>['kind'],
  opts?: { startingCash?: number; initialDebt?: number; stanceId?: 'cash_fortress' | 'balanced_shield' | 'gold_usd_hedge' },
): CrisisRunState {
  for (let i = 0; i < 80; i += 1) {
    let s = createCrisisRun(`${prefix}-${i}`, {
      startingCash: opts?.startingCash ?? 185_000_000,
      initialDebt: opts?.initialDebt ?? 20_000_000,
    })
    s = reduceCrisisRun(s, { type: 'select_stance', stanceId: opts?.stanceId ?? 'cash_fortress' })
    for (let step = 0; step < 30; step += 1) {
      if (s.phase === 'rolling') {
        s = reduceCrisisRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        if (s.pendingEncounter.kind === kind) return s
        const safe = s.pendingEncounter.choices.find(c => c.id === 'skip')?.id
          ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!.id
        s = reduceCrisisRun(s, { type: 'resolve_encounter', choiceId: safe })
      } else if (s.phase === 'round_report') {
        s = reduceCrisisRun(s, { type: 'continue_round' })
      } else {
        break
      }
    }
  }
  throw new Error(`Could not find ${kind} encounter for ${prefix}`)
}

test('createCrisisRun preserves 100% carryover cash/debt and passes isCrisisRunState', () => {
  assert.equal(CRISIS_TILES.length, 18)
  const r1 = createCrisisRun('', { startingCash: 172_500_000, initialDebt: 14_000_000 })
  const r2 = createCrisisRun('', { startingCash: 172_500_000, initialDebt: 14_000_000 })
  assert.notEqual(r1.seed, r2.seed)
  assert.equal(r1.cash, 172_500_000)
  assert.equal(r1.debt, 14_000_000)
  assert.equal(isCrisisRunState(r1), true)
  assert.equal(isCrisisRunState({ schemaVersion: 2, chapterId: 'chapter-3' }), false)
})

test('Chapter 4 custom gold, usd, treasury, illiquid, and bank inputs enforce exact math and ledger invariants', () => {
  // 1. Gold: custom_buy 3 chi, custom_sell 1 chi (1.5% spread)
  const sGold = findCrisisEncounter('ch4-gold', 'gold', { stanceId: 'gold_usd_hedge' })
  const goldBefore = sGold.goldChi
  const goldBuy = reduceCrisisRun(sGold, { type: 'resolve_encounter', choiceId: 'custom_buy', units: 2 })
  assert.equal(goldBuy.goldChi, goldBefore + 2)
  assert.equal(goldBuy.cash, sGold.cash - 2 * sGold.goldPriceVnd)
  assert.equal(goldBuy.ledger.length, sGold.ledger.length + 1)

  const goldSell = reduceCrisisRun(sGold, { type: 'resolve_encounter', choiceId: 'custom_sell', units: 1 })
  assert.equal(goldSell.goldChi, goldBefore - 1)
  assert.equal(goldSell.cash, sGold.cash + Math.round(sGold.goldPriceVnd * (1 - CRISIS_RATES.goldSellSpreadPct)))
  assert.equal(goldSell.ledger[0]?.kind, 'gold')

  // 2. USD: custom_buy 500 USD, custom_sell 200 USD (1% spread)
  const sUsd = findCrisisEncounter('ch4-usd', 'usd', { stanceId: 'gold_usd_hedge' })
  const usdBuy = reduceCrisisRun(sUsd, { type: 'resolve_encounter', choiceId: 'custom_buy', units: 500 })
  assert.equal(usdBuy.usdReserve, sUsd.usdReserve + 500)
  assert.equal(usdBuy.cash, sUsd.cash - 500 * sUsd.usdRateVnd)

  const usdSell = reduceCrisisRun(sUsd, { type: 'resolve_encounter', choiceId: 'custom_sell', units: 200 })
  assert.equal(usdSell.usdReserve, sUsd.usdReserve - 200)
  assert.equal(usdSell.cash, sUsd.cash + Math.round(200 * sUsd.usdRateVnd * (1 - CRISIS_RATES.usdSellSpreadPct)))

  // 3. Treasury: custom_buy 25M, custom_sell 10M
  const sTreas = findCrisisEncounter('ch4-treas', 'treasury', { stanceId: 'balanced_shield' })
  const treasBuy = reduceCrisisRun(sTreas, { type: 'resolve_encounter', choiceId: 'custom_buy', amountVnd: 25_000_000 })
  assert.equal(treasBuy.treasuryBond, sTreas.treasuryBond + 25_000_000)
  assert.equal(treasBuy.cash, sTreas.cash - 25_000_000)

  const treasSell = reduceCrisisRun(sTreas, { type: 'resolve_encounter', choiceId: 'custom_sell', amountVnd: 10_000_000 })
  assert.equal(treasSell.treasuryBond, sTreas.treasuryBond - 10_000_000)
  assert.equal(treasSell.cash, sTreas.cash + 10_000_000)

  // 4. Bank: deposit 15M, withdraw 10M (2% early penalty), fix rate (3M fee), repay 8M
  const sBank = findCrisisEncounter('ch4-bank', 'bank', { stanceId: 'balanced_shield', initialDebt: 30_000_000 })
  const bankWd = reduceCrisisRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_withdraw', amountVnd: 10_000_000 })
  assert.equal(bankWd.termDeposit, sBank.termDeposit - 10_000_000)
  assert.equal(bankWd.cash, sBank.cash + Math.round(10_000_000 * (1 - CRISIS_RATES.termEarlyPenaltyPct)))

  const bankFix = reduceCrisisRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_fix_rate' })
  assert.equal(bankFix.debtFixedRate, true)
  assert.equal(bankFix.cash, sBank.cash - CRISIS_RATES.restructureFeeVnd)

  const bankRepay = reduceCrisisRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_repay', amountVnd: 8_000_000 })
  assert.equal(bankRepay.debt, sBank.debt - 8_000_000)
  assert.equal(bankRepay.cash, sBank.cash - 8_000_000)
})

test('Chapter 4 disciplined 6-quarter defense completes deterministically and can achieve win goals', () => {
  const runDefensive = (seed: string): CrisisRunState => {
    let s = createCrisisRun(seed, { startingCash: 220_000_000, initialDebt: 10_000_000 })
    s = reduceCrisisRun(s, { type: 'select_stance', stanceId: 'balanced_shield' })
    for (let step = 0; step < 180 && s.phase !== 'finished'; step += 1) {
      if (s.phase === 'rolling') {
        s = reduceCrisisRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        const enc = s.pendingEncounter
        let chosen = enc.choices.find(c => c.id === 'skip')?.id ?? enc.choices[0]!.id
        if (enc.kind === 'obligation' && (enc.choices[0]?.cost ?? Infinity) <= s.cash) chosen = 'obl_pay_now'
        else if (enc.kind === 'stress_test' && enc.choices.some(c => c.id === 'stress_claim_bonus')) chosen = 'stress_claim_bonus'
        else if (enc.kind === 'treasury' && s.cash >= 65_000_000) {
          s = reduceCrisisRun(s, { type: 'resolve_encounter', choiceId: 'custom_buy', amountVnd: 20_000_000 })
          continue
        } else if (enc.kind === 'bank' && s.debt > 0 && s.cash >= 45_000_000) {
          s = reduceCrisisRun(s, { type: 'resolve_encounter', choiceId: 'bank_repay', amountVnd: Math.min(s.debt, 10_000_000) })
          continue
        } else if (enc.kind === 'macro_shock' && enc.choices.some(c => c.id === 'macro_reprice')) {
          chosen = 'macro_reprice'
        }
        s = reduceCrisisRun(s, { type: 'resolve_encounter', choiceId: chosen })
      } else if (s.phase === 'round_report') {
        s = reduceCrisisRun(s, { type: 'continue_round' })
      }
    }
    return s
  }

  const final1 = runDefensive('ch4-deterministic-seed')
  const final2 = runDefensive('ch4-deterministic-seed')
  assert.equal(final1.phase, 'finished')
  assert.equal(final1.reports.length, 6)
  assert.equal(computeCrisisNetWorth(final1), computeCrisisNetWorth(final2))
  assert.equal(computeCrisisLiquidationCash(final1), computeCrisisLiquidationCash(final2))
  assert.equal(final1.missedObligations, 0)
  assert.ok(computeCrisisNetWorth(final1) >= computeCrisisGoalNetWorth(final1))
  assert.ok(computeCrisisDebtRatio(final1) <= 0.4)
  assert.equal(final1.outcome, 'won')
})
