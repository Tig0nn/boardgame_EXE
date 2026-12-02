import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeAngelDilutionPct,
  computeAngelPreMoneyVnd,
  computeGrowthEconomics,
  computeGrowthNetWorth,
  computeGrowthValuation,
  createGrowthRun,
  getCentralKitchenCost,
  GROWTH_ECONOMICS,
  GROWTH_TILES,
  GROWTH_WIN_GOALS,
  isGrowthRunState,
  reduceGrowthRun,
  type GrowthRunState,
} from '../src/game/chapter5-growth/index.ts'

function findGrowthEncounter(
  prefix: string,
  kind: NonNullable<GrowthRunState['pendingEncounter']>['kind'],
  opts?: { startingCash?: number; initialDebt?: number; focusId?: 'organic_chain' | 'franchise_fast' | 'angel_scale' },
): GrowthRunState {
  for (let i = 0; i < 80; i += 1) {
    let s = createGrowthRun(`${prefix}-${i}`, {
      startingCash: opts?.startingCash ?? 300_000_000,
      initialDebt: opts?.initialDebt ?? 20_000_000,
    })
    s = reduceGrowthRun(s, { type: 'select_focus', focusId: opts?.focusId ?? 'organic_chain' })
    for (let step = 0; step < 32; step += 1) {
      if (s.phase === 'rolling') {
        s = reduceGrowthRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        if (s.pendingEncounter.kind === kind) return s
        const safe = s.pendingEncounter.choices.find(c => c.id === 'skip')?.id
          ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!.id
        s = reduceGrowthRun(s, { type: 'resolve_encounter', choiceId: safe })
      } else if (s.phase === 'round_report') {
        s = reduceGrowthRun(s, { type: 'continue_round' })
      } else {
        break
      }
    }
  }
  throw new Error(`Could not find ${kind} encounter for ${prefix}`)
}

test('createGrowthRun preserves carryover cash/debt and validates schema with isGrowthRunState', () => {
  assert.equal(GROWTH_TILES.length, 18)
  const r1 = createGrowthRun('', { startingCash: 280_000_000, initialDebt: 15_000_000 })
  const r2 = createGrowthRun('', { startingCash: 280_000_000, initialDebt: 15_000_000 })
  assert.notEqual(r1.seed, r2.seed)
  assert.equal(r1.cash, 280_000_000)
  assert.equal(r1.debt, 15_000_000)
  assert.equal(r1.ownedStores, 1)
  assert.equal(r1.founderOwnershipPct, 100)
  assert.equal(isGrowthRunState(r1), true)
  assert.equal(isGrowthRunState({ schemaVersion: 2, chapterId: 'chapter-4' }), false)
})

test('Central Kitchen lowers COGS 30% -> 20%, Franchise pays setup + recurring income, and custom Angel/Bank inputs work', () => {
  // 1. Store expand & Central Kitchen COGS reduction
  const sStore = findGrowthEncounter('ch5-store', 'store_expand')
  const afterStore = reduceGrowthRun(sStore, { type: 'resolve_encounter', choiceId: 'store_open_new' })
  assert.equal(afterStore.ownedStores, sStore.ownedStores + 1)
  assert.equal(afterStore.cash, sStore.cash - GROWTH_ECONOMICS.storeExpandCapex)

  const sKitchen = findGrowthEncounter('ch5-kitchen', 'central_kitchen')
  const beforeCogs = computeGrowthEconomics(sKitchen).cogsRatioPct
  assert.equal(beforeCogs, 30 + sKitchen.supplyCostInflPct)
  const afterKitchen = reduceGrowthRun(sKitchen, { type: 'resolve_encounter', choiceId: 'kitchen_build' })
  assert.equal(afterKitchen.centralKitchen, true)
  assert.equal(afterKitchen.cash, sKitchen.cash - getCentralKitchenCost(sKitchen))
  assert.equal(computeGrowthEconomics(afterKitchen).cogsRatioPct, beforeCogs - 10)

  const sKitchenDiscounted = findGrowthEncounter('ch5-kitchen-disc', 'central_kitchen', { focusId: 'angel_scale' })
  assert.equal(getCentralKitchenCost(sKitchenDiscounted), 40_000_000)

  // 2. Franchise deal
  const sFranchise = findGrowthEncounter('ch5-fran', 'franchise_deal')
  const afterFran = reduceGrowthRun(sFranchise, { type: 'resolve_encounter', choiceId: 'franchise_sign' })
  assert.equal(afterFran.franchiseStores, sFranchise.franchiseStores + 1)
  assert.equal(afterFran.cash, sFranchise.cash + GROWTH_ECONOMICS.franchiseSetupFeeVnd)

  // 3. Angel pitch custom fundraising calculates dilution against preMoney
  const sAngel = findGrowthEncounter('ch5-angel', 'angel_pitch')
  const preMoney = computeAngelPreMoneyVnd(sAngel)
  const expectedDilution = computeAngelDilutionPct(preMoney, 350_000_000)
  const afterAngel = reduceGrowthRun(sAngel, {
    type: 'resolve_encounter',
    choiceId: 'angel_custom_raise',
    amountVnd: 350_000_000,
  })
  assert.equal(afterAngel.cash, sAngel.cash + 350_000_000)
  assert.equal(afterAngel.capitalRaisedVnd, sAngel.capitalRaisedVnd + 350_000_000)
  assert.equal(afterAngel.founderOwnershipPct, Number((100 - expectedDilution).toFixed(1)))
  assert.equal(afterAngel.ledger[0]?.kind, 'angel_pitch')

  // 4. Bank custom loan & repay
  const sBank = findGrowthEncounter('ch5-bank', 'bank', { initialDebt: 60_000_000 })
  const afterLoan = reduceGrowthRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_loan', amountVnd: 100_000_000 })
  assert.equal(afterLoan.debt, sBank.debt + 100_000_000)
  assert.equal(afterLoan.cash, sBank.cash + 100_000_000)

  const afterRepay = reduceGrowthRun(sBank, { type: 'resolve_encounter', choiceId: 'bank_repay', amountVnd: 25_000_000 })
  assert.equal(afterRepay.debt, sBank.debt - 25_000_000)
  assert.equal(afterRepay.cash, sBank.cash - 25_000_000)
})

test('Chapter 5 disciplined expansion reaches >= 5B valuation, >= 3 stores, and >= 65% Founder ownership to win', () => {
  const simulateGrowth = (seed: string): GrowthRunState => {
    let s = createGrowthRun(seed, { startingCash: 320_000_000, initialDebt: 10_000_000 })
    s = reduceGrowthRun(s, { type: 'select_focus', focusId: 'angel_scale' })
    for (let step = 0; step < 190 && s.phase !== 'finished'; step += 1) {
      if (s.phase === 'rolling') {
        s = reduceGrowthRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        const enc = s.pendingEncounter
        let choiceId = enc.choices.find(c => c.id === 'skip')?.id ?? enc.choices[0]!.id
        if (enc.kind === 'central_kitchen' && !s.centralKitchen && s.cash >= getCentralKitchenCost(s)) {
          choiceId = 'kitchen_build'
        } else if (enc.kind === 'store_expand' && s.ownedStores < 3 && s.cash >= GROWTH_ECONOMICS.storeExpandCapex) {
          choiceId = 'store_open_new'
        } else if (enc.kind === 'franchise_deal' && enc.choices.some(c => c.id === 'franchise_sign')) {
          choiceId = 'franchise_sign'
        } else if (enc.kind === 'brand_boost' && s.cash >= 60_000_000) {
          choiceId = 'brand_campaign_25m'
        } else if (enc.kind === 'qa_audit' && (enc.choices[0]?.cost ?? Infinity) <= s.cash) {
          choiceId = 'qa_invest'
        } else if (enc.kind === 'supply_event' && enc.choices[0]?.gain) {
          choiceId = enc.choices[0].id
        } else if (enc.kind === 'angel_pitch' && s.ownedStores < 2 && s.founderOwnershipPct >= 82) {
          s = reduceGrowthRun(s, { type: 'resolve_encounter', choiceId: 'angel_custom_raise', amountVnd: 200_000_000 })
          continue
        }
        s = reduceGrowthRun(s, { type: 'resolve_encounter', choiceId })
      } else if (s.phase === 'round_report') {
        s = reduceGrowthRun(s, { type: 'continue_round' })
      }
    }
    return s
  }

  const final1 = simulateGrowth('ch5-win-path-2027')
  const final2 = simulateGrowth('ch5-win-path-2027')
  assert.equal(final1.phase, 'finished')
  assert.equal(final1.reports.length, 6)
  assert.equal(computeGrowthValuation(final1), computeGrowthValuation(final2))
  assert.ok(computeGrowthNetWorth(final1) > 0)
  assert.ok(final1.ownedStores + final1.franchiseStores >= GROWTH_WIN_GOALS.minTotalStores)
  assert.ok(final1.founderOwnershipPct >= GROWTH_WIN_GOALS.minFounderOwnershipPct)
  assert.ok(computeGrowthValuation(final1) >= GROWTH_WIN_GOALS.minValuationVnd)
  assert.equal(final1.outcome, 'won')
})
