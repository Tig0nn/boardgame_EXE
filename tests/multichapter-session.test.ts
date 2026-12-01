import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAPTERS } from '../src/data/chapters.ts'
import { Entitlements, MockEntitlementAdapter } from '../src/game/entitlements.ts'
import { MasterSessionManager, MASTER_SESSION_STORAGE_KEY, migrateLegacyChapterOneSave, type SessionStorageAdapter } from '../src/game/master-session.ts'

class MemoryStorage implements SessionStorageAdapter {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

test('registry describes five chapters with Free 1–3 and Pro 4–5', () => {
  assert.deepEqual(CHAPTERS.map(chapter => chapter.id), ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'])
  assert.ok(CHAPTERS.slice(0, 3).every(chapter => chapter.requiredTier === 'free'))
  assert.ok(CHAPTERS.slice(3).every(chapter => chapter.requiredTier === 'pro'))
  assert.deepEqual(CHAPTERS.map(chapter => chapter.status), ['available', 'available', 'coming-soon', 'coming-soon', 'coming-soon'])
})

test('entitlements allow only declared chapters and Pro features', () => {
  const free = new Entitlements()
  assert.equal(free.getTier(), 'free')
  assert.equal(free.canAccessChapter('chapter-3'), true)
  assert.equal(free.canAccessChapter('chapter-4'), false)
  assert.equal(free.canUseFeature('detailed-reports'), false)
  assert.equal(free.canUseFeature('unknown'), false)
  const pro = new Entitlements('pro')
  assert.equal(pro.canAccessChapter('chapter-5'), true)
  assert.equal(pro.canUseFeature('ai-companion-extended'), true)
  assert.equal(pro.canUseFeature('detailed-reports'), true)
})

test('chapter progression and staged release gate are checked before selection', () => {
  const session = new MasterSessionManager(new MemoryStorage())
  assert.equal(session.selectChapter('chapter-2'), false, 'Chapter 1 is a prerequisite')
  session.markChapterProgress('chapter-1', 'completed', 1)
  assert.equal(session.selectChapter('chapter-2'), true)
  session.markChapterProgress('chapter-2', 'completed', 1)
  session.markChapterProgress('chapter-3', 'completed', 1)
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-3')?.lockReason, 'coming-soon')
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-4')?.lockReason, 'coming-soon')
  assert.equal(session.selectChapter('chapter-4'), false)
  session.applyEntitlementAdapter(new MockEntitlementAdapter(true))
  assert.equal(session.selectChapter('chapter-4'), false, 'Pro does not bypass the staged release gate')
  assert.equal(session.selectChapter('chapter-99'), false)
})

test('mock Pro is disabled by default and persistent when explicitly enabled for dev', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  assert.equal(session.applyEntitlementAdapter(new MockEntitlementAdapter()), 'free')
  assert.equal(session.applyEntitlementAdapter(new MockEntitlementAdapter(true)), 'pro')
  assert.equal(JSON.parse(storage.getItem(MASTER_SESSION_STORAGE_KEY)!).tier, 'pro')
  assert.equal(new MasterSessionManager(storage).getTier(), 'pro')
})

test('chapter checkpoints and learned concepts persist without transferring money', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  const save = { seed: 'b18-save', cash: 50_000_000 }
  assert.equal(session.saveCheckpoint('chapter-1', save), true)
  session.addLearnedConcepts(['runway', 'liquidity', 'runway'])
  const restored = new MasterSessionManager(storage)
  assert.deepEqual(restored.getCheckpoint('chapter-1'), save)
  assert.deepEqual(restored.getSnapshot().learnedConcepts, ['runway', 'liquidity'])
  assert.equal(restored.getCheckpoint('chapter-2'), null)
})

test('legacy B18 save migration copies before marking complete and is idempotent', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  const legacy = { phase: 'rolling', cash: 50_000_000, boardLayout: 'B18' }
  assert.equal(migrateLegacyChapterOneSave(session, legacy), true)
  assert.deepEqual(session.getCheckpoint('chapter-1'), legacy)
  assert.equal(migrateLegacyChapterOneSave(session, null), true)
  assert.deepEqual(session.getCheckpoint('chapter-1'), legacy)
})

test('invalid session JSON falls back safely to Free Chapter 1', () => {
  const storage = new MemoryStorage()
  storage.values.set(MASTER_SESSION_STORAGE_KEY, '{broken json')
  const session = new MasterSessionManager(storage)
  assert.equal(session.getTier(), 'free')
  assert.equal(session.getSnapshot().activeChapterId, 'chapter-1')
  assert.equal(session.selectChapter('unknown'), false)
})
