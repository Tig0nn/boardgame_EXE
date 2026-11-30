import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAPTERS } from '../src/data/chapters.ts'
import { Entitlements, MockEntitlementAdapter } from '../src/game/entitlements.ts'
import { MasterSessionManager, MASTER_SESSION_STORAGE_KEY, type SessionStorageAdapter } from '../src/game/master-session.ts'

class MemoryStorage implements SessionStorageAdapter {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

test('chapter registry keeps Chapter 1 available and future chapters as placeholders', () => {
  assert.ok(CHAPTERS.length >= 4)
  assert.equal(CHAPTERS[0].id, 'chapter-1')
  assert.equal(CHAPTERS[0].status, 'available')
  assert.ok(CHAPTERS.slice(1).every(chapter => chapter.status === 'coming-soon' && chapter.requiredTier === 'pro'))
})

test('Free and Pro entitlements gate chapters and declared features', () => {
  const free = new Entitlements()
  assert.equal(free.getTier(), 'free')
  assert.equal(free.canAccessChapter('chapter-1'), true)
  assert.equal(free.canAccessChapter('chapter-2'), false)
  assert.equal(free.canAccessChapter('unknown'), false)
  assert.equal(free.canUseFeature('ai-companion-extended'), false)
  assert.equal(free.canUseFeature('unknown'), false)

  const pro = new Entitlements('pro')
  assert.equal(pro.getTier(), 'pro')
  assert.equal(pro.canAccessChapter('chapter-2'), true)
  assert.equal(pro.canUseFeature('ai-companion-extended'), true)
  assert.equal(pro.canUseFeature('detailed-reports'), true)
})

test('master session is the source for chapter access, progress and checkpoint persistence', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  assert.equal(session.getSnapshot().activeChapterId, 'chapter-1')
  assert.equal(session.getTier(), 'free')
  assert.equal(session.hasMigratedLegacySave(), false)
  assert.equal(session.selectChapter('chapter-2'), false)
  assert.equal(session.markChapterProgress('chapter-1', 'in-progress', 0.5), true)
  assert.equal(session.saveCheckpoint('chapter-1', { save: 'b18-checkpoint' }), true)
  session.markLegacySaveMigrated()

  session.applyEntitlementAdapter(new MockEntitlementAdapter())
  assert.equal(session.getTier(), 'pro')
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-2')?.locked, false)
  assert.equal(session.selectChapter('chapter-2'), false, 'Pro does not make a not-yet-released chapter playable')

  const restored = new MasterSessionManager(storage)
  assert.equal(restored.getTier(), 'pro')
  assert.equal(restored.hasMigratedLegacySave(), true)
  assert.equal(restored.getSnapshot().chapters['chapter-1'].status, 'in-progress')
  assert.deepEqual(restored.getCheckpoint('chapter-1'), { save: 'b18-checkpoint' })
  assert.equal(storage.getItem(MASTER_SESSION_STORAGE_KEY) !== null, true)
})

test('unknown chapter updates and non-serializable checkpoints fail without changing session', () => {
  const session = new MasterSessionManager(new MemoryStorage())
  assert.equal(session.selectChapter('chapter-99'), false)
  assert.equal(session.markChapterProgress('chapter-99', 'completed'), false)
  assert.equal(session.saveCheckpoint('chapter-1', () => 'not serializable'), false)
  assert.equal(session.getCheckpoint('chapter-1'), null)
})

test('invalid stored session falls back to a Free Chapter 1 session', () => {
  const storage = new MemoryStorage()
  storage.values.set(MASTER_SESSION_STORAGE_KEY, '{broken json')
  const session = new MasterSessionManager(storage)
  assert.equal(session.getTier(), 'free')
  assert.equal(session.getSnapshot().activeChapterId, 'chapter-1')
})
