import type { ChapterId } from '../../../src/data/chapters.ts'
import type { ChapterRunState } from '../../../src/game/chapter-runtime.ts'
import { generateGameSeed } from '../../../src/game/seed.ts'
import { createChapter2Run, chooseChapter2, advanceChapter2 } from '../../../src/game/chapter2/index.ts'
import { createChapter3Run, chooseChapter3, advanceChapter3 } from '../../../src/game/chapter3/index.ts'
import { createChapter4Run, chooseChapter4, advanceChapter4 } from '../../../src/game/chapter4/index.ts'
import { createChapter5Run, chooseChapter5, advanceChapter5 } from '../../../src/game/chapter5/index.ts'

export type PlayableChapterId = Exclude<ChapterId, 'chapter-1'>
export type CampaignRunAction = { type: 'choose'; decisionId: string } | { type: 'continue' }

export function createCampaignRun(
  chapterId: PlayableChapterId,
  seed = '',
  overrides?: { startingCash?: number; initialDebt?: number },
): ChapterRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  switch (chapterId) {
    case 'chapter-2': return createChapter2Run(internalSeed, overrides)
    case 'chapter-3': return createChapter3Run(internalSeed, overrides)
    case 'chapter-4': return createChapter4Run(internalSeed, overrides)
    case 'chapter-5': return createChapter5Run(internalSeed, overrides)
  }
}

export function isCampaignRunState(value: unknown, chapterId?: PlayableChapterId): value is ChapterRunState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<ChapterRunState>
  const isRecord = (entry: unknown): entry is Record<string, unknown> => !!entry && typeof entry === 'object' && !Array.isArray(entry)
  const isFiniteRecord = (entry: unknown): entry is Record<string, number> => isRecord(entry) && Object.values(entry).every(number => typeof number === 'number' && Number.isFinite(number))
  const isScenario = (entry: unknown) => isRecord(entry)
    && typeof entry.id === 'string' && typeof entry.title === 'string' && typeof entry.description === 'string'
    && ['demandBps', 'costBps', 'marketShockBps'].every(key => Number.isSafeInteger(entry[key]))
  const isOption = (entry: unknown) => isRecord(entry)
    && typeof entry.id === 'string' && typeof entry.title === 'string' && typeof entry.detail === 'string'
  const isHistoryRecord = (entry: unknown) => isRecord(entry)
    && Number.isInteger(entry.round) && typeof entry.scenarioTitle === 'string'
    && typeof entry.decisionId === 'string' && typeof entry.decisionTitle === 'string'
    && ['revenue', 'operatingCosts', 'operatingProfit', 'cashDelta', 'debtDelta', 'cashBefore', 'cashAfter', 'debtBefore', 'debtAfter'].every(key => Number.isSafeInteger(entry[key]))
    && typeof entry.insight === 'string' && isFiniteRecord(entry.metricsAfter)
  return state.schemaVersion === 1
    && ['chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'].includes(String(state.chapterId))
    && (!chapterId || state.chapterId === chapterId)
    && typeof state.seed === 'string'
    && (state.phase === 'decision' || state.phase === 'report' || state.phase === 'finished')
    && Number.isInteger(state.round) && Number(state.round) >= 1 && Number(state.round) <= 4
    && state.totalRounds === 4
    && Number.isSafeInteger(state.startingCash) && Number(state.startingCash) >= 0
    && isScenario(state.scenario) && isFiniteRecord(state.metrics)
    && Array.isArray(state.history) && state.history.every(isHistoryRecord)
    && Array.isArray(state.options) && state.options.every(isOption)
    && Number.isSafeInteger(state.cash) && Number(state.cash) >= 0
    && Number.isSafeInteger(state.debt) && Number(state.debt) >= 0
    && (state.outcome === null || state.outcome === 'won' || state.outcome === 'survived' || state.outcome === 'insolvent')
    && (state.phase === 'decision' ? state.history.length === Number(state.round) - 1 && state.options.length > 0 && state.outcome === null
      : state.phase === 'report' ? state.history.length === Number(state.round) && state.options.length === 0 && state.outcome === null
        : state.history.length >= 1 && state.options.length === 0 && state.outcome !== null)
}

export function reduceCampaignRun(state: ChapterRunState, action: CampaignRunAction): ChapterRunState {
  if (action.type === 'choose') {
    switch (state.chapterId) {
      case 'chapter-2': return chooseChapter2(state, action.decisionId)
      case 'chapter-3': return chooseChapter3(state, action.decisionId)
      case 'chapter-4': return chooseChapter4(state, action.decisionId)
      case 'chapter-5': return chooseChapter5(state, action.decisionId)
    }
  }
  switch (state.chapterId) {
    case 'chapter-2': return advanceChapter2(state)
    case 'chapter-3': return advanceChapter3(state)
    case 'chapter-4': return advanceChapter4(state)
    case 'chapter-5': return advanceChapter5(state)
  }
}
