import { CHAPTERS, type ChapterDefinition, type ChapterId, type SubscriptionTier } from '../data/chapters.ts'
import { Entitlements, type EntitlementAdapter } from './entitlements.ts'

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
}

export interface SessionStorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface ChapterView extends ChapterDefinition {
  progress: ChapterProgressStatus
  progressValue: number
  entitled: boolean
  locked: boolean
}

const isTier = (value: unknown): value is SubscriptionTier => value === 'free' || value === 'pro'
const isProgressStatus = (value: unknown): value is ChapterProgressStatus =>
  value === 'not-started' || value === 'in-progress' || value === 'completed'

function createInitialSnapshot(chapters: readonly ChapterDefinition[]): MasterSessionSnapshot {
  return {
    schemaVersion: 1,
    activeChapterId: 'chapter-1',
    tier: 'free',
    legacySaveMigrated: false,
    chapters: Object.fromEntries(chapters.map(chapter => [chapter.id, { status: 'not-started', progress: 0 }])),
  }
}
export class MasterSessionManager {
  private snapshot: MasterSessionSnapshot
  private readonly storage?: SessionStorageAdapter
  private readonly registry: readonly ChapterDefinition[]

  constructor(
    storage?: SessionStorageAdapter,
    registry: readonly ChapterDefinition[] = CHAPTERS,
  ) {
    this.storage = storage
    this.registry = registry
    this.snapshot = this.readSnapshot() ?? createInitialSnapshot(registry)
    for (const chapter of registry) {
      this.snapshot.chapters[chapter.id] ??= { status: 'not-started', progress: 0 }
    }
    if (!registry.some(chapter => chapter.id === this.snapshot.activeChapterId)) {
      this.snapshot.activeChapterId = registry[0]?.id ?? 'chapter-1'
    }
    this.persist()
  }

  getSnapshot(): MasterSessionSnapshot {
    return JSON.parse(JSON.stringify(this.snapshot)) as MasterSessionSnapshot
  }

  getTier(): SubscriptionTier {
    return this.snapshot.tier
  }

  hasMigratedLegacySave(): boolean {
    return this.snapshot.legacySaveMigrated
  }

  markLegacySaveMigrated(): void {
    this.snapshot.legacySaveMigrated = true
    this.persist()
  }

  getEntitlements(): Entitlements {
    return new Entitlements(this.snapshot.tier)
  }

  getChapters(): ChapterView[] {
    const entitlements = this.getEntitlements()
    return this.registry.map(chapter => {
      const progress = this.snapshot.chapters[chapter.id] ?? { status: 'not-started', progress: 0 }
      const entitled = entitlements.canAccessChapter(chapter.id)
      return {
        ...chapter,
        progress: progress.status,
        progressValue: progress.progress,
        entitled,
        locked: !entitled,
      }
    })
  }

  selectChapter(chapterId: string): boolean {
    const chapter = this.registry.find(candidate => candidate.id === chapterId)
    if (!chapter || chapter.status !== 'available' || !this.getEntitlements().canAccessChapter(chapterId)) return false
    this.snapshot.activeChapterId = chapter.id
    this.persist()
    return true
  }

  markChapterProgress(chapterId: string, status: ChapterProgressStatus, progress?: number): boolean {
    if (!this.registry.some(chapter => chapter.id === chapterId)) return false
    if (progress !== undefined && (!Number.isFinite(progress) || progress < 0 || progress > 1)) return false
    const current = this.snapshot.chapters[chapterId] ?? { status: 'not-started', progress: 0 }
    this.snapshot.chapters[chapterId] = {
      ...current,
      status,
      progress: progress ?? current.progress,
    }
    this.persist()
    return true
  }

  saveCheckpoint(chapterId: string, checkpoint: unknown): boolean {
    if (!this.registry.some(chapter => chapter.id === chapterId)) return false
    try {
      const encoded = JSON.stringify(checkpoint)
      if (encoded === undefined) return false
      const current = this.snapshot.chapters[chapterId] ?? { status: 'not-started', progress: 0 }
      this.snapshot.chapters[chapterId] = { ...current, checkpoint: JSON.parse(encoded) as unknown }
      this.persist()
      return true
    } catch {
      return false
    }
  }

  getCheckpoint<T>(chapterId: string): T | null {
    const checkpoint = this.snapshot.chapters[chapterId]?.checkpoint
    if (checkpoint === undefined) return null
    try {
      return JSON.parse(JSON.stringify(checkpoint)) as T
    } catch {
      return null
    }
  }

  applyEntitlementAdapter(adapter: EntitlementAdapter): SubscriptionTier {
    const tier = adapter.activatePro()
    if (!isTier(tier)) return this.snapshot.tier
    this.snapshot.tier = tier
    this.persist()
    return tier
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
      }
    } catch {
      return null
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(MASTER_SESSION_STORAGE_KEY, JSON.stringify(this.snapshot))
    } catch {
      // Storage failure must not prevent a playable session.
    }
  }
}
