import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyMergedLicenseToSnapshot,
  detectProgressConflict,
  hasMeaningfulProgress,
  mergeProEntitlement,
  summarizeSaveOption,
  type CloudSaveBundle,
} from '../src/game/cloud-sync.ts'
import type { ProLicenseRecord } from '../src/game/entitlements.ts'
import {
  MasterSessionManager,
  type MasterSessionSnapshot,
  type SessionStorageAdapter,
} from '../src/game/master-session.ts'
import { getProServerConfig, type ProServerConfig } from '../src/pro/server/config.ts'
import {
  handleBankWebhook,
  handleCreateOrder,
  handleMyProEntitlement,
  handleRestoreOrder,
} from '../src/pro/server/handlers.ts'
import { SupabaseProOrderStore, verifySupabaseUserToken } from '../src/pro/server/supabase.ts'

class MemorySessionStorage implements SessionStorageAdapter {
  private readonly store = new Map<string, string>()
  getItem(key: string): string | null {
    return this.store.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value)
  }
}

function makeBaseSnapshot(overrides: Partial<MasterSessionSnapshot> = {}): MasterSessionSnapshot {
  return {
    schemaVersion: 1,
    activeChapterId: 'chapter-1',
    tier: 'free',
    legacySaveMigrated: true,
    chapters: {
      'chapter-1': { status: 'not-started', progress: 0 },
      'chapter-2': { status: 'not-started', progress: 0 },
      'chapter-3': { status: 'not-started', progress: 0 },
      'chapter-4': { status: 'not-started', progress: 0 },
      'chapter-5': { status: 'not-started', progress: 0 },
    },
    learnedConcepts: [],
    wallet: { cash: 50_000_000, debt: 0, sourceChapterId: null, chapterBalances: {} },
    ...overrides,
  }
}

function createMockSupabaseFetch() {
  const orders = new Map<string, Record<string, unknown>>()
  const processedTxs = new Map<string, Record<string, unknown>>()
  const entitlements = new Map<string, Record<string, unknown>>()

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString()
    const method = (init?.method ?? 'GET').toUpperCase()
    const parsed = new URL(url)

    if (parsed.pathname === '/auth/v1/user') {
      const authHeader =
        init?.headers && !Array.isArray(init.headers)
          ? String((init.headers as Record<string, string>).Authorization ?? '')
          : ''
      if (authHeader === 'Bearer valid-google-jwt') {
        return new Response(JSON.stringify({ id: 'user-google-1', email: 'player@gmail.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ error: 'invalid jwt' }), { status: 401 })
    }

    if(parsed.pathname === '/rest/v1/rpc/pro_settle_sepay') {
      const i=JSON.parse(String(init?.body)),o=orders.get(i.p_order)!
      o.status='paid';o.paid_at=i.p_issued;o.license_token=i.p_token;o.license_expires_at=i.p_expires
      entitlements.set(String(o.user_id),{user_id:o.user_id,order_code:i.p_order,license_token:i.p_token,expires_at:i.p_expires})
      return new Response(JSON.stringify('paid'),{status:200})
    }
    if (parsed.pathname === '/rest/v1/pro_orders') {
      if (method === 'GET') {
        const eqParam = parsed.searchParams.get('order_code') ?? ''
        const orderCode = eqParam.replace(/^eq\./, '')
        const row = orders.get(orderCode)
        return new Response(JSON.stringify(row ? [row] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        orders.set(String(body.order_code), body)
        return new Response('', { status: 201 })
      }
    }

    if (parsed.pathname === '/rest/v1/pro_processed_txs') {
      if (method === 'GET') {
        const txKey = (parsed.searchParams.get('tx_key') ?? '').replace(/^eq\./, '')
        const row = processedTxs.get(txKey)
        return new Response(JSON.stringify(row ? [row] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        processedTxs.set(String(body.tx_key), body)
        return new Response('', { status: 201 })
      }
    }

    if (parsed.pathname === '/rest/v1/pro_entitlements') {
      if (method === 'GET') {
        const userId = (parsed.searchParams.get('user_id') ?? '').replace(/^eq\./, '')
        const row = entitlements.get(userId)
        return new Response(JSON.stringify(row ? [row] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        entitlements.set(String(body.user_id), body)
        return new Response('', { status: 201 })
      }
    }

    return new Response(JSON.stringify({ error: 'Unhandled mock URL' }), { status: 404 })
  }

  return { fakeFetch, orders, entitlements }
}

test('cloud-sync detects blank vs meaningful progress and conflict only when both differ', () => {
  const blankBundle: CloudSaveBundle = {
    masterSnapshot: makeBaseSnapshot(),
    chapter1Save: null,
  }
  assert.equal(hasMeaningfulProgress(blankBundle), false)
  assert.equal(detectProgressConflict(blankBundle, null), false)
  assert.equal(detectProgressConflict(blankBundle, blankBundle), false)

  const localProgressed: CloudSaveBundle = {
    masterSnapshot: makeBaseSnapshot({
      activeChapterId: 'chapter-2',
      chapters: {
        ...makeBaseSnapshot().chapters,
        'chapter-1': { status: 'completed', progress: 1 },
        'chapter-2': { status: 'in-progress', progress: 0.4 },
      },
      wallet: { cash: 95_000_000, debt: 0, sourceChapterId: 'chapter-1', chapterBalances: {} },
    }),
    chapter1Save: null,
  }
  assert.equal(hasMeaningfulProgress(localProgressed), true)
  // Blank local vs progressed cloud -> NO conflict (auto-apply cloud)
  assert.equal(detectProgressConflict(blankBundle, localProgressed), false)
  // Progressed local vs blank cloud -> NO conflict (auto-push local)
  assert.equal(detectProgressConflict(localProgressed, blankBundle), false)
  // Same state on both -> NO conflict
  assert.equal(detectProgressConflict(localProgressed, localProgressed), false)

  const cloudDifferent: CloudSaveBundle = {
    masterSnapshot: makeBaseSnapshot({
      activeChapterId: 'chapter-3',
      chapters: {
        ...makeBaseSnapshot().chapters,
        'chapter-1': { status: 'completed', progress: 1 },
        'chapter-2': { status: 'completed', progress: 1 },
        'chapter-3': { status: 'in-progress', progress: 0.25 },
      },
      wallet: { cash: 135_000_000, debt: 5_000_000, sourceChapterId: 'chapter-2', chapterBalances: {} },
    }),
    chapter1Save: '{"lap":2}',
  }
  assert.equal(detectProgressConflict(localProgressed, cloudDifferent), true)

  const summary = summarizeSaveOption(cloudDifferent)
  assert.equal(summary.highestChapter, 3)
  assert.equal(summary.completedChapters, 2)
  assert.equal(summary.walletCash, 135_000_000)
})

test('mergeProEntitlement keeps longest valid license across local/cloud and replaceSnapshot applies cleanly', () => {
  const now = 1_760_000_000_000
  const shorter: ProLicenseRecord = {
    token: 'a.b',
    orderCode: 'PBPRO223344',
    expiresAt: now + 5 * 86_400_000,
  }
  const longer: ProLicenseRecord = {
    token: 'c.d',
    orderCode: 'PBPRO556677',
    expiresAt: now + 28 * 86_400_000,
  }
  const expired: ProLicenseRecord = {
    token: 'e.f',
    orderCode: 'PBPRO8899AA',
    expiresAt: now - 1000,
  }

  assert.equal(mergeProEntitlement(shorter, longer, now)?.orderCode, 'PBPRO556677')
  assert.equal(mergeProEntitlement(longer, expired, now)?.orderCode, 'PBPRO556677')
  assert.equal(mergeProEntitlement(expired, null, now), null)

  const mergedSnap = applyMergedLicenseToSnapshot(makeBaseSnapshot(), longer, true, now)
  const storage = new MemorySessionStorage()
  const manager = new MasterSessionManager(storage)
  manager.replaceSnapshot(mergedSnap)

  assert.equal(manager.getTier(), 'pro')
  assert.equal(manager.getProLicense()?.orderCode, 'PBPRO556677')

  const reloaded = new MasterSessionManager(storage)
  assert.equal(reloaded.getTier(), 'pro')
  assert.equal(reloaded.enforceProductionProGuard(true, now + 1000), 'pro')
})

test('SupabaseProOrderStore uses atomic RPC and account-only restore, rejects guest claiming', async () => {
  const now = 1_760_000_000_000
  const { fakeFetch, entitlements } = createMockSupabaseFetch()
  const store = new SupabaseProOrderStore(
    'https://demo.supabase.co',
    'service-role-secret',
    fakeFetch,
    () => now,
  )
  const config: ProServerConfig = {
    ...getProServerConfig({
      SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
      PRO_PURCHASES_ENABLED:'1',
      PRO_BANK_CODE: 'MBBank',
      PRO_BANK_ACCOUNT: '0123456789',
      SEPAY_WEBHOOK_API_KEY: 'sepay-test-key',
      PRO_LICENSE_SECRET: 'hmac-secret-for-supabase-test',
    }),
  }

  // Verify user JWT resolution against /auth/v1/user mock
  const verifiedUser = await verifySupabaseUserToken('valid-google-jwt', config, fakeFetch)
  assert.equal(verifiedUser?.id, 'user-google-1')
  assert.equal(await verifySupabaseUserToken('bad-token', config, fakeFetch), null)

  const authenticate=async(token?:string|null)=>token==='B'?'user-google-2':token==='A'?'user-google-1':null
  // 1. Logged-in user creates order -> bound to userId; webhook automatically writes pro_entitlements
  const createdOrder = await handleCreateOrder({
    store,
    config,
    now,
    authenticate,accessToken:'A',
    clientIp: '10.1.0.1',
  })
  assert.equal(createdOrder.status, 200)
  assert.equal(createdOrder.body.linkedAccount, true)
  const linkedOrderCode = String(createdOrder.body.orderCode)

  const webhookRes = await handleBankWebhook({
    store,
    config,
    now: now + 4000,
    headers: { authorization: 'Apikey sepay-test-key' },
    rawBody: { id: 1,accountNumber:'0123456789',gateway:'MBBank', transferType: 'in', transferAmount: 29_000, content: linkedOrderCode },
  })
  assert.equal(webhookRes.status, 200)
  assert.equal(entitlements.has('user-google-1'), true)

  const myPro = await handleMyProEntitlement({
    store,
    config,
    now: now + 5000,
    authenticate,accessToken:'A',
  })
  assert.equal(myPro.status, 200)
  assert.equal(myPro.body.tier, 'pro')
  assert.equal((myPro.body.license as { orderCode: string }).orderCode, linkedOrderCode)

  // Guessing A's order does not authorize B; guests cannot create/claim a purchase.
  const other=await handleRestoreOrder({store,config,now:now+10000,authenticate,accessToken:'B',orderCodeRaw:linkedOrderCode})
  assert.equal(other.status,404)
  const guest=await handleCreateOrder({store,config,now:now+10000,authenticate})
  assert.equal(guest.status,401)
  const user2=await handleMyProEntitlement({store,config,now:now+10000,authenticate,accessToken:'B'})
  assert.equal(user2.body.tier,'free')
})
