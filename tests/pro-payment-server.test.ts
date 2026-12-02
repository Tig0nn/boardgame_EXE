import test from 'node:test'
import assert from 'node:assert/strict'
import { getProServerConfig, type ProServerConfig } from '../src/pro/server/config.ts'
import {
  handleBankWebhook,
  handleCreateOrder,
  handleOrderStatus,
  handleRestoreOrder,
  handleVerifyLicense,
} from '../src/pro/server/handlers.ts'
import { signProLicense, verifyProLicense } from '../src/pro/server/license.ts'
import { MemoryProOrderStore } from '../src/pro/server/redis.ts'
import {
  buildVietQrUrl,
  extractOrderCodeFromTransfer,
  generateOrderCode,
  normalizeOrderCode,
} from '../src/pro/server/vietqr.ts'

function createTestConfig(overrides: Partial<ProServerConfig> = {}): ProServerConfig {
  return {
    purchasesEnabled:true,
    bankCode: 'MBBank',
    bankAccount: '0123456789',
    bankAccountName: 'PLAYBOARD OWNER',
    priceVnd: 29_000,
    durationDays: 30,
    licenseSecret: 'super-secret-unit-test-key-32-chars',
    sepayWebhookApiKey: 'sepay-secret-key',
    cassoSecureToken: 'casso-secret-token',
    upstashUrl: '',
    upstashToken: '',
    supabaseUrl: '',
    supabaseServiceRoleKey: '',
    isProduction: false,
    ...overrides,
  }
}

test('vietqr order code generation, normalization, transfer matching, and QR URL', () => {
  const code = generateOrderCode()
  assert.match(code, /^PBPRO[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/)
  assert.equal(normalizeOrderCode(' pbpro-8k29xa '), 'PBPRO8K29XA')
  assert.equal(normalizeOrderCode('BADCODE'), null)

  assert.equal(
    extractOrderCodeFromTransfer('MBVCB.12345.PBPRO8K29XA.CT tu MOMO'),
    'PBPRO8K29XA',
  )
  assert.equal(
    extractOrderCodeFromTransfer('thanh toan playboard pbpro2a3b4c'),
    'PBPRO2A3B4C',
  )
  assert.equal(extractOrderCodeFromTransfer('Chuyen tien an trua 50k'), null)

  const qrUrl = buildVietQrUrl({
    bankCode: 'MBBank',
    bankAccount: '0123456789',
    amountVnd: 29_000,
    orderCode: 'PBPRO8K29XA',
  })
  assert.ok(qrUrl.startsWith('https://qr.sepay.vn/img?'))
  assert.ok(qrUrl.includes('acc=0123456789'))
  assert.ok(qrUrl.includes('bank=MBBank'))
  assert.ok(qrUrl.includes('amount=29000'))
  assert.ok(qrUrl.includes('des=PBPRO8K29XA'))
})

test('HMAC-SHA256 Pro license signing, verification, tamper rejection, and expiry', async () => {
  const secret = 'unit-test-hmac-secret-key'
  const now = 1_760_000_000_000
  const expiresAt = now + 30 * 86_400_000

  const issued = await signProLicense({ orderCode: 'PBPRO8K29XA', issuedAt: now, expiresAt }, secret)
  const validResult = await verifyProLicense(issued.token, secret, now + 1000)
  assert.equal(validResult.valid, true)
  if (validResult.valid) {
    assert.equal(validResult.payload.orderCode, 'PBPRO8K29XA')
    assert.equal(validResult.payload.tier, 'pro')
  }

  const wrongSecret = await verifyProLicense(issued.token, 'wrong-secret', now + 1000)
  assert.equal(wrongSecret.valid, false)
  if (!wrongSecret.valid) assert.equal(wrongSecret.reason, 'invalid-signature')

  const parts = issued.token.split('.')
  const tamperedToken = `${parts[0]}x.${parts[1]}`
  const tampered = await verifyProLicense(tamperedToken, secret, now + 1000)
  assert.equal(tampered.valid, false)

  const expired = await verifyProLicense(issued.token, secret, expiresAt + 1)
  assert.equal(expired.valid, false)
  if (!expired.valid) assert.equal(expired.reason, 'expired')

  const malformed = await verifyProLicense('not-a-valid-token', secret, now)
  assert.equal(malformed.valid, false)
  if (!malformed.valid) assert.equal(malformed.reason, 'malformed')
})

test('Pro payment flow: create order, SePay webhook activation, idempotency, restore, and verify', async () => {
  let clock = 1_760_000_000_000
  const store = new MemoryProOrderStore(() => clock)
  const config = createTestConfig()
  const authenticate=async()=> 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'

  const missingBank = await handleCreateOrder({
    store,
    config: createTestConfig({ bankAccount: '' }),
    authenticate,
    now: clock,
  })
  assert.equal(missingBank.status, 503)

  const created = await handleCreateOrder({ store, config, authenticate, clientIp: '10.0.0.1', now: clock })
  assert.equal(created.status, 200)
  assert.equal(created.body.ok, true)
  assert.equal(created.body.amountVnd, 29_000)
  const orderCode = String(created.body.orderCode)
  assert.match(orderCode, /^PBPRO[A-Z0-9]{6}$/)
  assert.ok(String(created.body.qrUrl).includes(orderCode))

  const pendingStatus = await handleOrderStatus({ orderCodeRaw: orderCode, store, config, authenticate, now: clock })
  assert.equal(pendingStatus.status, 200)
  assert.equal(pendingStatus.body.status, 'pending')

  const unpaidRestore = await handleRestoreOrder({
    orderCodeRaw: orderCode,
    clientIp: '10.0.0.2',
    store,
    config,
    authenticate,
    now: clock,
  })
  assert.equal(unpaidRestore.status, 402)

  // Outgoing transfer & unrelated transfer do not unlock Pro
  const ignoredOut = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock,
    headers: { authorization: 'Apikey sepay-secret-key' },
    rawBody: { id: 100, transferType: 'out', transferAmount: 29_000, content: orderCode },
  })
  assert.equal(ignoredOut.status, 200)
  assert.equal(ignoredOut.body.ignored, 1)

  const badAuth = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock,
    headers: { authorization: 'Apikey wrong-key' },
    rawBody: { id: 101, accountNumber:'0123456789',gateway:'MBBank', transferType: 'in', transferAmount: 29_000, content: orderCode },
  })
  assert.equal(badAuth.status, 401)

  // Underpayment marks order underpaid without activating Pro
  const underpaidWebhook = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock,
    headers: { authorization: 'Apikey sepay-secret-key' },
    rawBody: { id: 102, accountNumber:'0123456789',gateway:'MBBank', transferType: 'in', transferAmount: 10_000, content: `CK ${orderCode}` },
  })
  assert.equal(underpaidWebhook.status, 200)
  const underpaidStatus = await handleOrderStatus({ orderCodeRaw: orderCode, store, config, authenticate, now: clock })
  assert.equal(underpaidStatus.body.status, 'underpaid')
  assert.equal(underpaidStatus.body.paidAmountVnd, 10_000)

  // Exact payment activates Pro & returns signed token on status and restore
  const paidWebhook = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock + 5000,
    headers: { authorization: 'Apikey sepay-secret-key' },
    rawBody: {
      id: 103,
      accountNumber:'0123456789',gateway:'MBBank', transferType: 'in',
      transferAmount: 29_000,
      content: `NGUYEN VAN B chuyen tien ${orderCode}`,
    },
  })
  assert.equal(paidWebhook.status, 200)
  assert.equal((paidWebhook.body.activated as Array<{ orderCode: string }>).length, 1)

  // Duplicate webhook transaction ID is idempotent
  const duplicateWebhook = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock + 6000,
    headers: { authorization: 'Apikey sepay-secret-key' },
    rawBody: {
      id: 103,
      accountNumber:'0123456789',gateway:'MBBank', transferType: 'in',
      transferAmount: 29_000,
      content: orderCode,
    },
  })
  assert.equal(duplicateWebhook.status, 200)
  assert.equal(duplicateWebhook.body.alreadyProcessed, 1)

  const paidStatus = await handleOrderStatus({ orderCodeRaw: orderCode, store, config, authenticate, now: clock + 6000 })
  assert.equal(paidStatus.status, 200)
  assert.equal(paidStatus.body.status, 'paid')
  const license = paidStatus.body.license as { token: string; orderCode: string; expiresAt: number }
  assert.equal(license.orderCode, orderCode)

  const restored = await handleRestoreOrder({
    orderCodeRaw: orderCode.toLowerCase(),
    clientIp: '10.0.0.3',
    store,
    config,
    authenticate,
    now: clock + 10_000,
  })
  assert.equal(restored.status, 200)
  assert.equal((restored.body.license as { token: string }).token, license.token)

  const verified = await handleVerifyLicense({ token: license.token, store, authenticate, config, now: clock + 10_000 })
  assert.equal(verified.status, 200)
  assert.equal(verified.body.valid, true)
  assert.equal(verified.body.tier, 'pro')

  // Advance clock past 30 days -> expired across verify, status, and restore
  clock += 31 * 86_400_000
  const expiredVerify = await handleVerifyLicense({ token: license.token, store, authenticate, config, now: clock })
  assert.equal(expiredVerify.body.valid, false)
  assert.equal(expiredVerify.body.tier, 'free')

  const expiredRestore = await handleRestoreOrder({
    orderCodeRaw: orderCode,
    clientIp: '10.0.0.4',
    store,
    config,
    authenticate,
    now: clock,
  })
  assert.equal(expiredRestore.status, 410)
})

test('Legacy Casso cannot bypass SePay-only atomic settlement; rate limits and config fail closed', async () => {
  const clock = 1_760_000_000_000
  const store = new MemoryProOrderStore(() => clock)
  const config = createTestConfig()
  const authenticate=async()=> 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'

  const order = await handleCreateOrder({ store, config, authenticate, clientIp: '10.0.1.1', now: clock })
  const orderCode = String(order.body.orderCode)

  const cassoRes = await handleBankWebhook({
    store,
    config,
    authenticate,
    now: clock + 2000,
    headers: { 'secure-token': 'casso-secret-token' },
    rawBody: {
      error: 0,
      data: [
        { id: 'tx-noise', amount: 50_000, description: 'Tien an toi' },
        { id: 'tx-valid', amount: 29_000, description: `CASSO CK ${orderCode}` },
      ],
    },
  })
  assert.equal(cassoRes.status, 200)
  assert.equal((cassoRes.body.activated as Array<{ orderCode: string }>).length, 0)
  assert.equal(cassoRes.body.ignored, 2)

  for (let i = 0; i < 10; i += 1) {
    await handleRestoreOrder({ orderCodeRaw: orderCode, authenticate, clientIp: '10.0.1.9', store, config, now: clock })
  }
  const rateLimited = await handleRestoreOrder({
    orderCodeRaw: orderCode,
    clientIp: '10.0.1.9',
    store,
    config,
    authenticate,
    now: clock,
  })
  assert.equal(rateLimited.status, 429)

  const prodNoSecret = getProServerConfig({
    VERCEL_ENV: 'production',
    PRO_BANK_CODE: 'MBBank',
    PRO_BANK_ACCOUNT: '0123456789',
  })
  assert.equal(prodNoSecret.isProduction, true)
  assert.equal(prodNoSecret.licenseSecret, '')
})
