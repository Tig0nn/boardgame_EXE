import type { RealEstateRunState } from '../../../src/game/chapter2-realestate/index.ts'
import type { ChapterRunState } from '../../../src/game/chapter-runtime.ts'
import type { CoffeeRunState } from '../../../src/game/chapter2-coffee/index.ts'
import type { StocksRunState } from '../../../src/game/chapter3-stocks/index.ts'
import type { CrisisRunState } from '../../../src/game/chapter4-crisis/index.ts'
import type { GrowthRunState } from '../../../src/game/chapter5-growth/index.ts'
import type { createGameplayAnalytics } from './core.ts'
import type { GameSignal, Outcome } from './schema.ts'

type Run = RealEstateRunState | ChapterRunState | CoffeeRunState | StocksRunState | CrisisRunState | GrowthRunState
type Observer = Pick<ReturnType<typeof createGameplayAnalytics>, 'gameStarted' | 'transition'>

/** Only canonical committed reports; no portfolio, seed or financial values leave the adapter. */
export function chapterSignal(run: Run): GameSignal {
  const total = 'totalMonths' in run ? run.totalMonths : run.totalRounds
  const completed = 'totalMonths' in run ? run.reports.map(report => report.month)
    : 'reports' in run ? run.reports.map(report => report.round) : run.history.map(report => report.round)
  let outcome: Outcome | undefined
  if (run.phase === 'finished') outcome = run.outcome === 'won' ? 'victory'
    : run.outcome === 'bankrupt' || run.outcome === 'insolvent' ? 'insolvent' : 'defeat'
  return { key: `${run.chapterId}:${run.seed}`, mode: 'local', chapterId: run.chapterId,
    totalLaps: total, completedLaps: completed, outcome }
}

export function observeChapterStart(observer: Observer, run: Run, replay = false): void {
  try { void observer.gameStarted(chapterSignal(run), replay).catch(() => {}) } catch { /* fail-open gameplay */ }
}

export function observeChapterTransition(observer: Observer, before: Run, after: Run): void {
  if (before === after) return
  try { void observer.transition(chapterSignal(before), chapterSignal(after)).catch(() => {}) } catch { /* fail-open gameplay */ }
}
