import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAPTERS } from '../src/data/chapters.ts'
import { Entitlements, MockEntitlementAdapter, PRO_SUBSCRIPTION_PLAN, TrialEntitlementAdapter } from '../src/game/entitlements.ts'
import { extractChapterOneCarryover, MasterSessionManager, MASTER_SESSION_STORAGE_KEY, migrateLegacyChapterOneSave, type SessionStorageAdapter } from '../src/game/master-session.ts'
import { createCampaignRun } from '../mobile_app/src/game/campaign-engines.ts'

class MemoryStorage implements SessionStorageAdapter {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

test('registry describes five available chapters with Free 1–3, Pro 4–5, and 29k Pro plan', () => {
  assert.deepEqual(CHAPTERS.map(chapter => chapter.id), ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'])
  assert.ok(CHAPTERS.slice(0, 3).every(chapter => chapter.requiredTier === 'free'))
  assert.ok(CHAPTERS.slice(3).every(chapter => chapter.requiredTier === 'pro'))
  assert.deepEqual(CHAPTERS.map(chapter => chapter.status), ['available', 'available', 'available', 'available', 'available'])
  assert.equal(PRO_SUBSCRIPTION_PLAN.priceVnd, 29_000)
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

test('chapter progression and Pro tier are both required to unlock Chapters 4 and 5', () => {
  const session = new MasterSessionManager(new MemoryStorage())
  assert.equal(session.selectChapter('chapter-2'), false, 'Chapter 1 is a prerequisite')
  session.markChapterProgress('chapter-1', 'completed', 1)
  assert.equal(session.selectChapter('chapter-2'), true)
  session.markChapterProgress('chapter-2', 'completed', 1)
  assert.equal(session.selectChapter('chapter-3'), true)

  // Enabling Pro BEFORE completing Chapter 3 must still lock Chapter 4 by progression
  session.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-4')?.lockReason, 'progression')
  assert.equal(session.selectChapter('chapter-4'), false, 'Pro does not skip Chapter 3 progression requirement')

  // Reverting to Free locks Chapter 4 by Pro even after Chapter 3 completion
  session.setTier('free')
  session.markChapterProgress('chapter-3', 'completed', 1)
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-3')?.lockReason, null)
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-4')?.lockReason, 'pro')
  assert.equal(session.selectChapter('chapter-4'), false)

  // With both Chapter 3 completed AND Pro enabled, Chapter 4 unlocks while Chapter 5 waits for Chapter 4
  session.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-4')?.lockReason, null)
  assert.equal(session.selectChapter('chapter-4'), true)
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-5')?.lockReason, 'progression')
  assert.equal(session.selectChapter('chapter-5'), false)

  session.markChapterProgress('chapter-4', 'completed', 1)
  assert.equal(session.getChapters().find(chapter => chapter.id === 'chapter-5')?.lockReason, null)
  assert.equal(session.selectChapter('chapter-5'), true)
  assert.equal(session.selectChapter('chapter-99'), false)
})

test('mock/trial Pro adapters persist tier in session storage and allow downgrading to Free', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  assert.equal(session.applyEntitlementAdapter(new MockEntitlementAdapter()), 'free')
  assert.equal(session.applyEntitlementAdapter(new TrialEntitlementAdapter(true)), 'pro')
  assert.equal(JSON.parse(storage.getItem(MASTER_SESSION_STORAGE_KEY)!).tier, 'pro')
  assert.equal(new MasterSessionManager(storage).getTier(), 'pro')
  session.setTier('free')
  assert.equal(new MasterSessionManager(storage).getTier(), 'free')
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

test('persistent wallet carries 100% cash and debt across chapters with no floor and preserves legacy snapshots', () => {
  const storage = new MemoryStorage()
  const session = new MasterSessionManager(storage)
  assert.equal(session.getWallet().cash, 50_000_000)
  assert.equal(session.getWallet().debt, 0)

  assert.equal(session.recordChapterCarryover('chapter-1', 12_500_000, 4_000_000, 'won'), true)
  const restored = new MasterSessionManager(storage)
  assert.deepEqual(restored.getWallet(), {
    cash: 12_500_000,
    debt: 4_000_000,
    sourceChapterId: 'chapter-1',
    chapterBalances: {
      'chapter-1': { cash: 12_500_000, debt: 4_000_000, outcome: 'won' },
    },
  })

  const run = createCampaignRun('chapter-2', 'carryover-test', {
    startingCash: restored.getWallet().cash,
    initialDebt: restored.getWallet().debt,
  })
  assert.equal(run.startingCash, 12_500_000)
  assert.equal(run.cash, 12_500_000)
  assert.equal(run.debt, 4_000_000)

  // Backward compatibility with legacy snapshot missing wallet
  const legacySnapshot = JSON.parse(storage.getItem(MASTER_SESSION_STORAGE_KEY)!)
  delete legacySnapshot.wallet
  storage.setItem(MASTER_SESSION_STORAGE_KEY, JSON.stringify(legacySnapshot))
  const migrated = new MasterSessionManager(storage)
  assert.equal(migrated.getWallet().cash, 50_000_000)
  assert.equal(migrated.getWallet().debt, 0)
})

test('extractChapterOneCarryover preserves exact net liquid funds and debt without double counting', () => {
  assert.deepEqual(extractChapterOneCarryover(90_000_000, 10_000_000, 0, 0), {
    cash: 100_000_000,
    debt: 10_000_000,
  })
  assert.deepEqual(extractChapterOneCarryover(-5_000_000, 20_000_000, 0, 0), {
    cash: 15_000_000,
    debt: 20_000_000,
  })
  assert.deepEqual(extractChapterOneCarryover(-15_000_000, 10_000_000, 0, 0), {
    cash: 0,
    debt: 15_000_000,
  })
})


test('verified Pro license persists and Production guard downgrades unsigned or expired Pro state', () => {
  const storage = new MemoryStorage()
  const now = 1_760_000_000_000

  // Tampered localStorage with tier='pro' and no license must downgrade in Production
  storage.setItem(
    MASTER_SESSION_STORAGE_KEY,
    JSON.stringify({
      schemaVersion: 1,
      activeChapterId: 'chapter-1',
      tier: 'pro',
      legacySaveMigrated: true,
      chapters: {},
      learnedConcepts: [],
    }),
  )
  const tamperedSession = new MasterSessionManager(storage)
  assert.equal(tamperedSession.enforceProductionProGuard(false, now), 'pro')
  assert.equal(tamperedSession.enforceProductionProGuard(true, now), 'free')
  assert.equal(tamperedSession.getTier(), 'free')

  // Valid server-issued Pro license activates Pro and survives Production guard until expiry
  const expiresAt = now + 30 * 86_400_000
  assert.equal(
    tamperedSession.applyVerifiedProLicense(
      { token: 'payloadBase64.signatureBase64', orderCode: 'PBPRO8K29XA', expiresAt },
      now,
    ),
    'pro',
  )
  const reloaded = new MasterSessionManager(storage)
  assert.equal(reloaded.enforceProductionProGuard(true, now + 1000), 'pro')
  assert.equal(reloaded.getProLicense()?.orderCode, 'PBPRO8K29XA')

  // Once expired, Production guard revokes Pro back to Free
  assert.equal(reloaded.enforceProductionProGuard(true, expiresAt + 1), 'free')
  assert.equal(reloaded.getProLicense(), null)

  // Explicit clearProLicense clears active license and drops back to Free
  reloaded.applyVerifiedProLicense(
    { token: 'payloadBase64.signatureBase64', orderCode: 'PBPRO2A3B4C', expiresAt },
    now,
  )
  assert.equal(reloaded.getTier(), 'pro')
  reloaded.clearProLicense()
  assert.equal(reloaded.getTier(), 'free')
  assert.equal(reloaded.getProLicense(), null)
})
