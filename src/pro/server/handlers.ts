import {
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
  authenticate?: (token?: string | null) => Promise<string | null>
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
  ctx: ProHandlerContext,
  config: ProServerConfig,
): Promise<string | null> {
  if (ctx.authenticate) return ctx.authenticate(accessToken)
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

  if (!config.purchasesEnabled) return {status:503,body:{ok:false,error:'Thanh toán đang tạm khóa.'}}
  const owner = await resolveRequesterUserId(params.accessToken, params, config)
  if (!owner) return {status:401,body:{ok:false,error:'Đăng nhập Google trước khi mua Premium.'}}
  if (!store?.settlePayment) {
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

  const requesterUserId = owner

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
  params: ProHandlerContext & { orderCodeRaw: unknown; accessToken?: string | null },
): Promise<ProApiResult> {
  const { config, store, now } = resolveDeps(params)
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

  const requester = await resolveRequesterUserId(params.accessToken, params, config)
  if (!requester) return {status:401,body:{ok:false,error:'Đăng nhập Google để xem đơn.'}}
  const order = await store.getOrder(orderCode)
  if (!order || !order.userId || order.userId !== requester) {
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
  account?: string
  bank?: string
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
    const transferType = typeof obj.transferType === 'string' ? obj.transferType.toLowerCase() : ''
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
    const txId = Number.isSafeInteger(obj.id) && Number(obj.id) > 0 ? String(obj.id) : ''
    return {
      transfers: [{ txId, amountVnd: amountRaw, descriptionText: text, account: String(obj.accountNumber ?? ''), bank: String(obj.gateway ?? '') }],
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

    // New SePay flow only; old payOS numeric codes never match PBPRO.
    if (provider !== 'sepay' || !tx.txId || tx.account !== config.bankAccount ||
        tx.bank !== 'MBBank' || config.bankCode !== 'MBBank' || !Number.isSafeInteger(tx.amountVnd)) {
      ignored += 1; continue
    }
    if (!store.settlePayment) return {status:503,body:{ok:false,error:'Atomic settlement unavailable'}}
    const order = await store.getOrder(orderCode)
    if (!order?.userId || order.amountVnd !== 29000 || tx.amountVnd > order.amountVnd) { ignored += 1; continue }
    const txKey = provider + ':' + tx.txId
    const issued = await signProLicense({orderCode,issuedAt:now,expiresAt:now + 30 * 86400000},config.licenseSecret)
    const result = await store.settlePayment({orderCode,userId:order.userId,txKey,amountVnd:tx.amountVnd,now,token:issued.token,expiresAt:issued.expiresAt})
    if (result === 'paid') activated.push({orderCode,expiresAt:issued.expiresAt})
    else if (result === 'duplicate') alreadyProcessed += 1
    else if (result === 'underpaid') underpaid.push({orderCode,paidAmountVnd:tx.amountVnd,expectedVnd:order.amountVnd})
    else ignored += 1
  }

  return {
    status: 200,
    body: {
      ok: true,
      success: true,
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

  const requester = await resolveRequesterUserId(params.accessToken, params, config)
  if (!requester) return {status:401,body:{ok:false,error:'Đăng nhập Google để xem đơn.'}}
  const order = await store.getOrder(orderCode)
  if (!order || !order.userId || order.userId !== requester) {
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


  return {
    status: 200,
    body: {
      ok: true,
      orderCode,
      tier: 'pro',
      claimedToAccount: false,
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
    params,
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

  const paid = await store.getOrder(entitlement.orderCode)
  if (!paid || paid.status !== 'paid' || paid.userId !== requesterUserId || paid.licenseToken !== entitlement.token || paid.licenseExpiresAt !== entitlement.expiresAt) {
    return {status:200,body:{ok:true,tier:'free',license:null}}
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
  params: ProHandlerContext & { token: unknown; accessToken?: string | null },
): Promise<ProApiResult> {
  const { config, now } = resolveDeps(params)
  if (!config.licenseSecret) {
    return {
      status: 503,
      body: { ok: false, error: 'Thiếu PRO_LICENSE_SECRET trên máy chủ.' },
    }
  }

  const mine = await handleMyProEntitlement(params)
  if (mine.status !== 200 || mine.body.tier !== 'pro' || (mine.body.license as {token?:string})?.token !== params.token) {
    return {status:200,body:{ok:true,valid:false,tier:'free'}}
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
