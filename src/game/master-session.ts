import { CHAPTERS } from '../data/chapters.ts'
import type { ChapterDefinition, ChapterId, SubscriptionTier } from '../data/chapters.ts'
import { Entitlements } from './entitlements.ts'
import type { EntitlementAdapter } from './entitlements.ts'

export const MASTER_SESSION_STORAGE_KEY = 'playboard:master-session:v1'
export type ChapterProgressStatus = 'not-started' | 'in-progress' | 'completed'

export interface ChapterProgress {
  status: ChapterProgressStatus
  progress: number
  checkpoint?: unknown
}

export interface MasterSessionSnapshot {
  schemaVersion: 1
  activeChapterId: ChapterId
  tier: SubscriptionTier
  legacySaveMigrated: boolean
  chapters: Record<string, ChapterProgress>
  learnedConcepts: string[]
}

export interface SessionStorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type ChapterLockReason = 'pro' | 'progression' | 'coming-soon' | null

export interface ChapterView extends ChapterDefinition {
  progress: ChapterProgressStatus
  progressValue: number
  locked: boolean
  lockReason: ChapterLockReason
}

const isTier = (value: unknown): value is SubscriptionTier => value === 'free' || value === 'pro'
const isProgressStatus = (value: unknown): value is ChapterProgressStatus =>
  value === 'not-started' || value === 'in-progress' || value === 'completed'

function initialSnapshot(chapters: readonly ChapterDefinition[]): MasterSessionSnapshot {
  return {
    schemaVersion: 1,
    activeChapterId: 'chapter-1',
    tier: 'free',
    legacySaveMigrated: false,
    chapters: Object.fromEntries(chapters.map(chapter => [chapter.id, { status: 'not-started', progress: 0 }])),
    learnedConcepts: [],
  }
}

export class MasterSessionManager {
  private snapshot: MasterSessionSnapshot
  private readonly storage?: SessionStorageAdapter
  private readonly registry: readonly ChapterDefinition[]

  constructor(storage?: SessionStorageAdapter, registry: readonly ChapterDefinition[] = CHAPTERS) {
    this.storage = storage
    this.registry = registry
    this.snapshot = this.readSnapshot() ?? initialSnapshot(registry)
    for (const chapter of registry) this.snapshot.chapters[chapter.id] ??= { status: 'not-started', progress: 0 }
    if (!registry.some(chapter => chapter.id === this.snapshot.activeChapterId)) this.snapshot.activeChapterId = registry[0]?.id ?? 'chapter-1'
    this.persist()
  }

  getSnapshot(): MasterSessionSnapshot {
    return JSON.parse(JSON.stringify(this.snapshot)) as MasterSessionSnapshot
  }

  getTier(): SubscriptionTier {
    return this.snapshot.tier
  }

  getEntitlements(): Entitlements {
    return new Entitlements(this.snapshot.tier)
  }

  hasMigratedLegacySave(): boolean {
    return this.snapshot.legacySaveMigrated
  }

  markLegacySaveMigrated(): void {
    this.snapshot.legacySaveMigrated = true
    this.persist()
  }

  getChapters(): ChapterView[] {
    const entitlements = this.getEntitlements()
    return this.registry.map(chapter => {
      const progress = this.snapshot.chapters[chapter.id] ?? { status: 'not-started', progress: 0 }
      const priorChapter = chapter.prerequisiteId ? this.snapshot.chapters[chapter.prerequisiteId] : undefined
      const progressionLocked = !!chapter.prerequisiteId && priorChapter?.status !== 'completed'
      const lockReason: ChapterLockReason = chapter.status !== 'available'
        ? 'coming-soon'
        : !entitlements.canAccessChapter(chapter.id)
          ? 'pro'
          : progressionLocked ? 'progression' : null
      return { ...chapter, progress: progress.status, progressValue: progress.progress, locked: lockReason !== null, lockReason }
    })
  }

  selectChapter(chapterId: string): boolean {
    const chapter = this.registry.find(candidate => candidate.id === chapterId)
    const view = this.getChapters().find(candidate => candidate.id === chapterId)
    if (!chapter || !view || view.locked) return false
    this.snapshot.activeChapterId = chapter.id
    this.persist()
    return true
  }

  markChapterProgress(chapterId: string, status: ChapterProgressStatus, progress?: number): boolean {
    if (!this.registry.some(chapter => chapter.id === chapterId)) return false
    if (progress !== undefined && (!Number.isFinite(progress) || progress < 0 || progress > 1)) return false
    const current = this.snapshot.chapters[chapterId] ?? { status: 'not-started' as const, progress: 0 }
    this.snapshot.chapters[chapterId] = { ...current, status, progress: progress ?? current.progress }
    this.persist()
    return true
  }

  saveCheckpoint(chapterId: string, checkpoint: unknown): boolean {
    if (!this.registry.some(chapter => chapter.id === chapterId)) return false
    try {
      const encoded = JSON.stringify(checkpoint)
      if (encoded === undefined) return false
      const current = this.snapshot.chapters[chapterId] ?? { status: 'not-started' as const, progress: 0 }
      this.snapshot.chapters[chapterId] = { ...current, checkpoint: JSON.parse(encoded) as unknown }
      this.persist()
      return true
    } catch {
      return false
    }
  }

  getCheckpoint<T>(chapterId: string): T | null {
    const checkpoint = this.snapshot.chapters[chapterId]?.checkpoint
    if (checkpoint === undefined || checkpoint === null) return null
    try { return JSON.parse(JSON.stringify(checkpoint)) as T } catch { return null }
  }

  addLearnedConcepts(concepts: readonly string[]): void {
    this.snapshot.learnedConcepts = Array.from(new Set([...this.snapshot.learnedConcepts, ...concepts.filter(Boolean)]))
    this.persist()
  }

  applyEntitlementAdapter(adapter: EntitlementAdapter): SubscriptionTier {
    try {
      const tier = adapter.activatePro()
      if (isTier(tier)) this.snapshot.tier = tier
    } catch { /* An unavailable adapter must leave the current tier unchanged. */ }
    this.persist()
    return this.snapshot.tier
  }

  setTier(tier: SubscriptionTier): void {
    this.snapshot.tier = tier
    this.persist()
  }

  private readSnapshot(): MasterSessionSnapshot | null {
    try {
      const raw = this.storage?.getItem(MASTER_SESSION_STORAGE_KEY)
      if (!raw) return null
      const data = JSON.parse(raw) as Partial<MasterSessionSnapshot>
      if (data.schemaVersion !== 1 || !isTier(data.tier) || typeof data.activeChapterId !== 'string' || !data.chapters || typeof data.chapters !== 'object') return null
      const chapters: Record<string, ChapterProgress> = {}
      for (const [id, value] of Object.entries(data.chapters)) {
        if (!value || typeof value !== 'object') continue
        const entry = value as Partial<ChapterProgress>
        if (!isProgressStatus(entry.status)) continue
        const progress = typeof entry.progress === 'number' && Number.isFinite(entry.progress) && entry.progress >= 0 && entry.progress <= 1 ? entry.progress : 0
        chapters[id] = { status: entry.status, progress, ...(entry.checkpoint === undefined ? {} : { checkpoint: entry.checkpoint }) }
      }
      return {
        schemaVersion: 1,
        activeChapterId: data.activeChapterId,
        tier: data.tier,
        legacySaveMigrated: data.legacySaveMigrated === true,
        chapters,
        learnedConcepts: Array.isArray(data.learnedConcepts) ? data.learnedConcepts.filter((value): value is string => typeof value === 'string') : [],
      }
    } catch {
      return null
    }
  }

  private persist(): void {
    try { this.storage?.setItem(MASTER_SESSION_STORAGE_KEY, JSON.stringify(this.snapshot)) } catch { /* A blocked/full store must not block a current run. */ }
  }
}

/** Preserve a previous B18 save until its chapter checkpoint has been copied successfully. */
export function migrateLegacyChapterOneSave(session: MasterSessionManager, legacySave: unknown | null): boolean {
  if (session.hasMigratedLegacySave()) return true
  if (legacySave !== null && !session.getCheckpoint('chapter-1') && !session.saveCheckpoint('chapter-1', legacySave)) return false
  session.markLegacySaveMigrated()
  return true
}
