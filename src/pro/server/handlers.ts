import {
  PAID_ORDER_TTL_SECONDS,
  PENDING_ORDER_TTL_SECONDS,
  getProServerConfig,
  isBankConfigured,
  type ProServerConfig,
} from './config.ts'
import { signProLicense, verifyProLicense } from './license.ts'
import {
  createOrderStore,
  type ProOrderRecord,
  type ProOrderStore,
} from './redis.ts'
import { verifySupabaseUserToken } from './supabase.ts'
import {
  buildVietQrUrl,
  extractOrderCodeFromTransfer,
  generateOrderCode,
  normalizeOrderCode,
} from './vietqr.ts'

export interface ProApiResult {
  status: number
  body: Record<string, unknown>
}

export interface ProHandlerContext {
  config?: ProServerConfig
  store?: ProOrderStore | null
  now?: number
}

function resolveDeps(ctx: ProHandlerContext): {
  config: ProServerConfig
  store: ProOrderStore | null
  now: number
} {
  const config = ctx.config ?? getProServerConfig()
  const store = ctx.store !== undefined ? ctx.store : createOrderStore(config).store
  const now = ctx.now ?? Date.now()
  return { config, store, now }
}

async function resolveRequesterUserId(
  accessToken: string | null | undefined,
  explicitUserId: string | null | undefined,
  config: ProServerConfig,
): Promise<string | null> {
  if (typeof explicitUserId === 'string' && explicitUserId.trim().length > 0) {
    return explicitUserId.trim()
  }
  const verified = await verifySupabaseUserToken(accessToken, config)
  return verified?.id ?? null
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  targetName: string,
): string {
  const lowerTarget = targetName.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lowerTarget || value === undefined) continue
    const raw = Array.isArray(value) ? value[0] : value
    return typeof raw === 'string' ? raw.trim() : ''
  }
  return ''
}

function extractSepayApiKey(authHeader: string): string {
  if (!authHeader) return ''
  const spaceIdx = authHeader.indexOf(' ')
  if (spaceIdx <= 0) return ''
  const scheme = authHeader.slice(0, spaceIdx).trim().toLowerCase()
  if (scheme !== 'apikey' && scheme !== 'bearer') return ''
  return authHeader.slice(spaceIdx + 1).trim()
}

function parseJsonBody(rawBody: unknown): unknown {
  if (typeof rawBody === 'string') {
    if (!rawBody.trim()) return {}
    return JSON.parse(rawBody) as unknown
  }
  if (rawBody && typeof rawBody === 'object') return rawBody
  return {}
}

export async function handleCreateOrder(
  params: ProHandlerContext & {
    clientIp?: string
    accessToken?: string | null
    userId?: string | null
  },
): Promise<ProApiResult> {
  const { config, store, now } = resolveDeps(params)
  const clientIp = params.clientIp ?? '127.0.0.1'

  if (!store) {
    return {
      status: 503,
      body: {
        ok: false,
        error: 'Chưa cấu hình Supabase hoặc Upstash Redis trên Vercel để lưu đơn thanh toán.',
      },
    }
  }

  if (!isBankConfigured(config) || !config.licenseSecret) {
    return {
      status: 503,
      body: { ok: false, error: 'Cổng thanh toán VietQR chưa được cấu hình đầy đủ trên máy chủ.' },
    }
  }

  const rate = await store.checkRateLimit(`create:${clientIp}`, 12, 60)
  if (!rate.allowed) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Bạn tạo mã QR quá nhanh. Vui lòng thử lại sau ít giây.',
        retryAfter: rate.retryAfterSeconds,
      },
    }
  }

  let orderCode = ''
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidate = generateOrderCode()
    const existing = await store.getOrder(candidate)
    if (!existing) {
      orderCode = candidate
      break
    }
  }
  if (!orderCode) {
    return {
      status: 500,
      body: { ok: false, error: 'Không thể khởi tạo mã đơn mới. Vui lòng thử lại.' },
    }
  }

  const requesterUserId = await resolveRequesterUserId(
    params.accessToken,
    params.userId,
    config,
  )

  const record: ProOrderRecord = {
    orderCode,
    ...(requesterUserId ? { userId: requesterUserId } : {}),
    planId: 'playboard-pro',
    amountVnd: config.priceVnd,
    status: 'pending',
    createdAt: now,
    expiresAt: now + PENDING_ORDER_TTL_SECONDS * 1000,
  }
  await store.saveOrder(record, PENDING_ORDER_TTL_SECONDS)

  const qrUrl = buildVietQrUrl({
    bankCode: config.bankCode,
    bankAccount: config.bankAccount,
    bankAccountName: config.bankAccountName,
    amountVnd: config.priceVnd,
    orderCode,
  })

  return {
    status: 200,
    body: {
      ok: true,
      orderCode,
      planId: 'playboard-pro',
      amountVnd: config.priceVnd,
      durationDays: config.durationDays,
      bankCode: config.bankCode,
      bankAccount: config.bankAccount,
      bankAccountName: config.bankAccountName,
      transferContent: orderCode,
      qrUrl,
      expiresAt: record.expiresAt,
      linkedAccount: Boolean(requesterUserId),
    },
  }
}

export async function handleOrderStatus(
  params: ProHandlerContext & { orderCodeRaw: unknown },
): Promise<ProApiResult> {
  const { store, now } = resolveDeps(params)
  if (!store) {
    return {
      status: 503,
      body: { ok: false, error: 'Chưa cấu hình cơ sở dữ liệu thanh toán trên máy chủ.' },
    }
  }

  const orderCode = normalizeOrderCode(params.orderCodeRaw)
  if (!orderCode) {
    return {
      status: 400,
      body: { ok: false, error: 'Mã đơn không hợp lệ (định dạng PBPROXXXXXX).' },
    }
  }

  const order = await store.getOrder(orderCode)
  if (!order) {
    return {
      status: 404,
      body: { ok: false, error: 'Không tìm thấy mã đơn hoặc đơn đã hết hạn.' },
    }
  }

  if (order.status === 'paid' && order.licenseToken && order.licenseExpiresAt) {
    if (order.licenseExpiresAt <= now) {
      return {
        status: 200,
        body: { ok: true, orderCode, status: 'expired', amountVnd: order.amountVnd },
      }
    }
    return {
      status: 200,
      body: {
        ok: true,
        orderCode,
        status: 'paid',
        amountVnd: order.amountVnd,
        paidAt: order.paidAt,
        license: {
          token: order.licenseToken,
          orderCode,
          expiresAt: order.licenseExpiresAt,
        },
      },
    }
  }

  if (order.status === 'underpaid') {
    return {
      status: 200,
      body: {
        ok: true,
        orderCode,
        status: 'underpaid',
        amountVnd: order.amountVnd,
        paidAmountVnd: order.paidAmountVnd ?? 0,
      },
    }
  }

  if (order.expiresAt <= now) {
    return {
      status: 200,
      body: { ok: true, orderCode, status: 'expired', amountVnd: order.amountVnd },
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      orderCode,
      status: 'pending',
      amountVnd: order.amountVnd,
      expiresAt: order.expiresAt,
    },
  }
}

interface NormalizedBankTransfer {
  txId: string
  amountVnd: number
  descriptionText: string
}

function extractIncomingTransfers(
  provider: 'sepay' | 'casso',
  payload: unknown,
): { transfers: NormalizedBankTransfer[]; skippedOutgoing: number } {
  if (!payload || typeof payload !== 'object') {
    return { transfers: [], skippedOutgoing: 0 }
  }

  if (provider === 'sepay') {
    const obj = payload as Record<string, unknown>
    const transferType = typeof obj.transferType === 'string' ? obj.transferType.toLowerCase() : 'in'
    if (transferType !== 'in') {
      return { transfers: [], skippedOutgoing: 1 }
    }
    const amountRaw = Number(obj.transferAmount ?? obj.amount ?? 0)
    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      return { transfers: [], skippedOutgoing: 0 }
    }
    const text = [obj.code, obj.content, obj.description]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ')
    const txId = String(obj.id ?? obj.referenceCode ?? '').trim()
    return {
      transfers: [{ txId, amountVnd: Math.round(amountRaw), descriptionText: text }],
      skippedOutgoing: 0,
    }
  }

  const root = payload as { data?: unknown }
  const items = Array.isArray(root.data) ? root.data : [payload]
  const transfers: NormalizedBankTransfer[] = []
  let skippedOutgoing = 0

  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const amountRaw = Number(obj.amount ?? 0)
    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      skippedOutgoing += 1
      continue
    }
    const descriptionText = [obj.description, obj.content]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ')
    const txId = String(obj.id ?? obj.tid ?? '').trim()
    transfers.push({ txId, amountVnd: Math.round(amountRaw), descriptionText })
  }

  return { transfers, skippedOutgoing }
}

export async function handleBankWebhook(
  params: ProHandlerContext & {
    headers: Record<string, string | string[] | undefined>
    rawBody: unknown
  },
): Promise<ProApiResult> {
  const { config, store, now } = resolveDeps(params)

  if (!store) {
    return {
      status: 503,
      body: { ok: false, error: 'Chưa cấu hình cơ sở dữ liệu thanh toán trên máy chủ.' },
    }
  }

  const hasAnyWebhookSecret =
    config.sepayWebhookApiKey.length > 0 || config.cassoSecureToken.length > 0
  if (!hasAnyWebhookSecret || !config.licenseSecret) {
    return {
      status: 503,
      body: { ok: false, error: 'Chưa cấu hình secret Webhook / License trên máy chủ.' },
    }
  }

  const sepayIncomingKey = extractSepayApiKey(readHeader(params.headers, 'authorization'))
  const cassoIncomingToken = readHeader(params.headers, 'secure-token')

  let provider: 'sepay' | 'casso' | null = null
  if (
    config.sepayWebhookApiKey.length > 0 &&
    constantTimeEqual(sepayIncomingKey, config.sepayWebhookApiKey)
  ) {
    provider = 'sepay'
  } else if (
    config.cassoSecureToken.length > 0 &&
    constantTimeEqual(cassoIncomingToken, config.cassoSecureToken)
  ) {
    provider = 'casso'
  }

  if (!provider) {
    return {
      status: 401,
      body: { ok: false, error: 'Webhook signature / API key không hợp lệ.' },
    }
  }

  let parsedBody: unknown
  try {
    parsedBody = parseJsonBody(params.rawBody)
  } catch {
    return {
      status: 400,
      body: { ok: false, error: 'Webhook JSON payload không hợp lệ.' },
    }
  }

  const { transfers, skippedOutgoing } = extractIncomingTransfers(provider, parsedBody)
  const activated: Array<{ orderCode: string; expiresAt: number }> = []
  const underpaid: Array<{ orderCode: string; paidAmountVnd: number; expectedVnd: number }> = []
  let ignored = skippedOutgoing
  let alreadyProcessed = 0

  for (const tx of transfers) {
    const orderCode = extractOrderCodeFromTransfer(tx.descriptionText)
    if (!orderCode) {
      ignored += 1
      continue
    }

    const txKey = `${provider}:${tx.txId || `${orderCode}:${tx.amountVnd}:${now}`}`
    if (await store.hasProcessedTransaction(txKey)) {
      alreadyProcessed += 1
      continue
    }

    const order = await store.getOrder(orderCode)
    if (!order) {
      ignored += 1
      continue
    }

    if (order.status === 'paid' && order.licenseToken) {
      await store.markTransactionProcessed(txKey, orderCode, PAID_ORDER_TTL_SECONDS)
      alreadyProcessed += 1
      continue
    }

    if (tx.amountVnd < order.amountVnd) {
      await store.saveOrder(
        {
          ...order,
          status: 'underpaid',
          paidAmountVnd: tx.amountVnd,
          transactionId: txKey,
          provider,
        },
        PENDING_ORDER_TTL_SECONDS,
      )
      await store.markTransactionProcessed(txKey, orderCode, PENDING_ORDER_TTL_SECONDS)
      underpaid.push({
        orderCode,
        paidAmountVnd: tx.amountVnd,
        expectedVnd: order.amountVnd,
      })
      continue
    }

    const licenseExpiresAt = now + config.durationDays * 86_400_000
    const issued = await signProLicense(
      { orderCode, issuedAt: now, expiresAt: licenseExpiresAt },
      config.licenseSecret,
    )

    await store.saveOrder(
      {
        ...order,
        status: 'paid',
        paidAt: now,
        paidAmountVnd: tx.amountVnd,
        licenseToken: issued.token,
        licenseExpiresAt: issued.expiresAt,
        transactionId: txKey,
        provider,
      },
      PAID_ORDER_TTL_SECONDS,
    )
    await store.markTransactionProcessed(txKey, orderCode, PAID_ORDER_TTL_SECONDS)

    if (order.userId && store.saveUserEntitlement) {
      await store.saveUserEntitlement({
        userId: order.userId,
        orderCode,
        token: issued.token,
        expiresAt: issued.expiresAt,
      })
    }

    activated.push({ orderCode, expiresAt: issued.expiresAt })
  }

  return {
    status: 200,
    body: {
      ok: true,
      provider,
      activated,
      underpaid,
      ignored,
      alreadyProcessed,
    },
  }
}

export async function handleRestoreOrder(
  params: ProHandlerContext & {
    orderCodeRaw: unknown
    clientIp?: string
    accessToken?: string | null
    userId?: string | null
  },
): Promise<ProApiResult> {
  const { config, store, now } = resolveDeps(params)
  const clientIp = params.clientIp ?? '127.0.0.1'

  if (!store) {
    return {
      status: 503,
      body: { ok: false, error: 'Chưa cấu hình cơ sở dữ liệu thanh toán trên máy chủ.' },
    }
  }

  const rate = await store.checkRateLimit(`restore:${clientIp}`, 10, 60)
  if (!rate.allowed) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Bạn thử khôi phục quá nhiều lần. Vui lòng đợi 1 phút.',
        retryAfter: rate.retryAfterSeconds,
      },
    }
  }

  const orderCode = normalizeOrderCode(params.orderCodeRaw)
  if (!orderCode) {
    return {
      status: 400,
      body: { ok: false, error: 'Vui lòng nhập đúng Mã đơn (ví dụ: PBPRO8K29XA).' },
    }
  }

  const order = await store.getOrder(orderCode)
  if (!order) {
    return {
      status: 404,
      body: { ok: false, error: 'Không tìm thấy mã đơn này trên hệ thống.' },
    }
  }

  if (order.status === 'underpaid') {
    return {
      status: 402,
      body: {
        ok: false,
        error: `Mã đơn ${orderCode} mới chuyển thiếu (${order.paidAmountVnd ?? 0}đ / ${order.amountVnd}đ).`,
      },
    }
  }

  if (order.status !== 'paid' || !order.licenseToken || !order.licenseExpiresAt) {
    return {
      status: 402,
      body: {
        ok: false,
        error: `Mã đơn ${orderCode} chưa ghi nhận thanh toán thành công.`,
      },
    }
  }

  if (order.licenseExpiresAt <= now) {
    return {
      status: 410,
      body: {
        ok: false,
        error: `Gói Pro của mã đơn ${orderCode} đã hết hạn 30 ngày. Hãy tạo mã QR mới để gia hạn.`,
      },
    }
  }

  const requesterUserId = await resolveRequesterUserId(
    params.accessToken,
    params.userId,
    config,
  )
  let claimedToAccount = false
  if (requesterUserId && (!order.userId || order.userId === requesterUserId)) {
    if (!order.userId) {
      await store.saveOrder({ ...order, userId: requesterUserId }, PAID_ORDER_TTL_SECONDS)
    }
    if (store.saveUserEntitlement) {
      await store.saveUserEntitlement({
        userId: requesterUserId,
        orderCode,
        token: order.licenseToken,
        expiresAt: order.licenseExpiresAt,
      })
      claimedToAccount = true
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      orderCode,
      tier: 'pro',
      claimedToAccount,
      license: {
        token: order.licenseToken,
        orderCode,
        expiresAt: order.licenseExpiresAt,
      },
    },
  }
}

export async function handleMyProEntitlement(
  params: ProHandlerContext & {
    accessToken?: string | null
    userId?: string | null
  },
): Promise<ProApiResult> {
  const { config, store, now } = resolveDeps(params)

  if (!store || !store.getUserEntitlement) {
    return {
      status: 503,
      body: { ok: false, error: 'Chưa cấu hình lưu trữ gói Pro theo tài khoản trên máy chủ.' },
    }
  }

  const requesterUserId = await resolveRequesterUserId(
    params.accessToken,
    params.userId,
    config,
  )
  if (!requesterUserId) {
    return {
      status: 401,
      body: { ok: false, error: 'Phiên đăng nhập Google chưa hợp lệ.' },
    }
  }

  const entitlement = await store.getUserEntitlement(requesterUserId)
  if (!entitlement || entitlement.expiresAt <= now) {
    return {
      status: 200,
      body: { ok: true, tier: 'free', license: null },
    }
  }

  if (config.licenseSecret) {
    const verified = await verifyProLicense(entitlement.token, config.licenseSecret, now)
    if (!verified.valid) {
      return {
        status: 200,
        body: { ok: true, tier: 'free', license: null },
      }
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      tier: 'pro',
      license: {
        token: entitlement.token,
        orderCode: entitlement.orderCode,
        expiresAt: entitlement.expiresAt,
      },
    },
  }
}

export async function handleVerifyLicense(
  params: ProHandlerContext & { token: unknown },
): Promise<ProApiResult> {
  const { config, now } = resolveDeps(params)
  if (!config.licenseSecret) {
    return {
      status: 503,
      body: { ok: false, error: 'Thiếu PRO_LICENSE_SECRET trên máy chủ.' },
    }
  }

  const verified = await verifyProLicense(params.token, config.licenseSecret, now)
  if (!verified.valid) {
    return {
      status: 200,
      body: {
        ok: true,
        valid: false,
        tier: 'free',
        reason: verified.reason,
      },
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      valid: true,
      tier: 'pro',
      orderCode: verified.payload.orderCode,
      expiresAt: verified.payload.expiresAt,
    },
  }
}
