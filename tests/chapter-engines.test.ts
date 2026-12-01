import test from 'node:test'
import assert from 'node:assert/strict'
import { createChapter2Run, chooseChapter2, advanceChapter2 } from '../src/game/chapter2/index.ts'
import { createChapter3Run, chooseChapter3, advanceChapter3 } from '../src/game/chapter3/index.ts'
import { createChapter4Run, chooseChapter4, advanceChapter4 } from '../src/game/chapter4/index.ts'
import { createChapter5Run, chooseChapter5, advanceChapter5 } from '../src/game/chapter5/index.ts'
import type { ChapterRunState } from '../src/game/chapter-runtime.ts'
import { isCampaignRunState } from '../mobile_app/src/game/campaign-engines.ts'

const engines = [
  { name: 'startup', create: createChapter2Run, choose: chooseChapter2, advance: advanceChapter2 },
  { name: 'operations', create: createChapter3Run, choose: chooseChapter3, advance: advanceChapter3 },
  { name: 'crisis', create: createChapter4Run, choose: chooseChapter4, advance: advanceChapter4 },
  { name: 'fundraising', create: createChapter5Run, choose: chooseChapter5, advance: advanceChapter5 },
]

function play(engine: typeof engines[number], seed: string, strategy: (state: ChapterRunState) => string = state => state.options[0].id) {
  let state = engine.create(seed)
  while (state.phase !== 'finished') {
    if (state.phase === 'decision') state = engine.choose(state, strategy(state))
    else state = engine.advance(state)
  }
  return state
}

for (const engine of engines) {
  test(`${engine.name} engine replays a four-period seed exactly and rejects duplicate/stale actions`, () => {
    const first = engine.create('same-seed')
    const chosen = engine.choose(first, first.options[0].id)
    assert.equal(engine.choose(chosen, first.options[0].id), chosen)
    assert.equal(engine.advance(first), first, 'cannot advance before a decision report')
    assert.deepEqual(play(engine, 'same-seed'), play(engine, 'same-seed'))
    const finished = play(engine, 'same-seed')
    assert.equal(finished.phase, 'finished')
    assert.equal(finished.history.length, 4)
    assert.ok(['won', 'survived', 'insolvent'].includes(finished.outcome ?? ''))
    assert.ok(Number.isSafeInteger(finished.cash) && finished.cash >= 0)
    assert.ok(Number.isSafeInteger(finished.debt) && finished.debt >= 0)
  })

  test(`${engine.name} balance sample stays deterministic across 100 seeds`, () => {
    const outcomes = new Map<string, number>()
    for (let index = 0; index < 100; index++) {
      const strategy = (run: ChapterRunState) => run.options[(run.round - 1) % run.options.length].id
      const state = play(engine, `${engine.name}-balance-${index}`, strategy)
      outcomes.set(state.outcome ?? 'missing', (outcomes.get(state.outcome ?? 'missing') ?? 0) + 1)
      assert.equal(state.history.length, 4)
      assert.ok(state.history.every(record => [record.revenue, record.operatingCosts, record.cashAfter, record.debtAfter].every(Number.isSafeInteger)))
      assert.ok(state.history.every(record => record.metricsAfter && Object.values(record.metricsAfter).every(Number.isFinite)))
    }
    assert.ok((outcomes.get('insolvent') ?? 0) < 100, `${engine.name} should leave some seeds survivable`)
  })
}

test('startup decisions expose unit economics and calculate quarterly break-even from price and costs', () => {
  const initial = createChapter2Run('startup-unit-economics')
  const state = chooseChapter2(initial, 'lean')
  const unitsSold = Math.round(1_400 * initial.scenario.demandBps / 10_000)
  const variableCostPerUnit = Math.round(12_000 * initial.scenario.costBps / 10_000)
  const revenue = unitsSold * 30_000
  const operatingCosts = 12_000_000 + unitsSold * variableCostPerUnit

  assert.equal(state.metrics.unitsSold, unitsSold)
  assert.equal(state.metrics.breakEvenUnits, Math.ceil(12_000_000 / (30_000 - 12_000)))
  assert.equal(state.metrics.pricePerUnit, 30_000)
  assert.equal(state.metrics.variableCostPerUnit, variableCostPerUnit)
  assert.equal(state.history[0].revenue, revenue)
  assert.equal(state.history[0].operatingCosts, operatingCosts)
  assert.equal(state.history[0].operatingProfit, revenue - operatingCosts)
  assert.equal(state.metrics.breakEvenPeriods, revenue >= operatingCosts ? 1 : 0)
  assert.ok(state.metrics.runwayPeriods >= 0 && state.metrics.runwayPeriods <= 12)
  assert.match(state.history[0].insight, /điểm hòa vốn/)
})

test('campaign checkpoints reject malformed state before the UI resumes it', () => {
  const valid = createChapter2Run('checkpoint-seed')
  assert.equal(isCampaignRunState(valid, 'chapter-2'), true)
  assert.equal(isCampaignRunState(valid, 'chapter-3'), false)
  assert.equal(isCampaignRunState({ ...valid, scenario: undefined }, 'chapter-2'), false)
  assert.equal(isCampaignRunState({ ...valid, options: 'bad' }, 'chapter-2'), false)
  assert.equal(isCampaignRunState({ ...valid, cash: Number.MAX_SAFE_INTEGER + 1 }, 'chapter-2'), false)
  assert.equal(isCampaignRunState({ ...valid, totalRounds: 9 }, 'chapter-2'), false)
})
