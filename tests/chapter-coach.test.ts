import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeChapterDecision, summarizeChapterStrategy } from '../src/game/chapter-coach.ts'
import { createChapter2Run, chooseChapter2, advanceChapter2 } from '../src/game/chapter2/index.ts'
import { createChapter3Run, chooseChapter3, advanceChapter3 } from '../src/game/chapter3/index.ts'
import { createChapter4Run, chooseChapter4, advanceChapter4 } from '../src/game/chapter4/index.ts'
import { createChapter5Run, chooseChapter5, advanceChapter5 } from '../src/game/chapter5/index.ts'
import type { ChapterRunState } from '../src/game/chapter-runtime.ts'
import { createCampaignRun } from '../mobile_app/src/game/campaign-engines.ts'

const engines = [
  { id: 'chapter-2', create: createChapter2Run, choose: chooseChapter2, advance: advanceChapter2 },
  { id: 'chapter-3', create: createChapter3Run, choose: chooseChapter3, advance: advanceChapter3 },
  { id: 'chapter-4', create: createChapter4Run, choose: chooseChapter4, advance: advanceChapter4 },
  { id: 'chapter-5', create: createChapter5Run, choose: chooseChapter5, advance: advanceChapter5 },
] as const

for (const engine of engines) {
  test(`${engine.id} coach provides deterministic pre-decision briefs without mutating state or leaking hidden multipliers`, () => {
    const initial = engine.create('secret-internal-seed-xyz')
    const snapshot = JSON.stringify(initial)

    const briefA = analyzeChapterDecision(initial)
    const briefB = analyzeChapterDecision(initial)

    assert.deepEqual(briefA, briefB)
    assert.equal(JSON.stringify(initial), snapshot)
    assert.ok(['positive', 'caution', 'warning'].includes(briefA.severity))
    assert.ok(briefA.headline.length > 0 && briefA.detail.length > 0)

    for (const option of initial.options) {
      const hint = briefA.optionHints[option.id]
      assert.ok(hint, `Missing coach hint for option ${option.id}`)
      assert.ok(['Thấp', 'Trung bình', 'Cao'].includes(hint.riskTag))
      assert.ok(hint.tradeOff.length > 0)
    }

    const serialized = JSON.stringify(briefA)
    assert.ok(!serialized.includes('secret-internal-seed-xyz'), 'Coach must never expose internal seed')
    assert.doesNotMatch(serialized, /demandBps|costBps|marketShockBps/, 'Coach must not expose raw engine fields')
  })

  test(`${engine.id} coach summarizes completed 4-round strategy deterministically without mentioning seed`, () => {
    let state: ChapterRunState = engine.create('summary-secret-seed-99')
    while (state.phase !== 'finished') {
      state = state.phase === 'decision'
        ? engine.choose(state, state.options[0].id)
        : engine.advance(state)
    }

    const reviewA = summarizeChapterStrategy(state)
    const reviewB = summarizeChapterStrategy(state)
    assert.deepEqual(reviewA, reviewB)
    assert.ok(reviewA.styleLabel.length > 0)
    assert.ok(reviewA.summary.length > 0)
    assert.ok(reviewA.turningPoint.length > 0)
    assert.ok(reviewA.nextRunTip.length > 0)

    const serialized = JSON.stringify(reviewA)
    assert.ok(!serialized.includes('summary-secret-seed-99'))
    assert.doesNotMatch(serialized.toLowerCase(), /\bseed\b/)
  })
}

test('coach raises warning severity when cash is critically low or runway <= 2', () => {
  const lowCashState: ChapterRunState = {
    ...createChapter2Run('low-cash-check'),
    cash: 15_000_000,
    metrics: {
      breakEvenPeriods: 0,
      runwayPeriods: 1,
      modelScore: 0,
      unitsSold: 500,
      breakEvenUnits: 667,
      pricePerUnit: 30_000,
      fixedCosts: 12_000_000,
      variableCostPerUnit: 12_000,
      grossMarginBps: 6_000,
    },
  }

  const brief = analyzeChapterDecision(lowCashState)
  assert.equal(brief.severity, 'warning')
  assert.match(brief.headline, /runway/i)
  assert.match(brief.optionHints.expand.tradeOff, /Rủi ro cao/)
})

test('createCampaignRun auto-generates unique random internal seeds when no seed is provided', () => {
  const firstRun = createCampaignRun('chapter-2')
  const secondRun = createCampaignRun('chapter-2')
  assert.ok(firstRun.seed.length >= 16)
  assert.ok(secondRun.seed.length >= 16)
  assert.notEqual(firstRun.seed, secondRun.seed)
})
