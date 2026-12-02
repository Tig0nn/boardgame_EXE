import { features, type Feature } from './features.ts'

export const billingProjectRef = 'whafkpoyjevhicmsfwtr'
export type PilotClientConfig = { origin: string; authUrl: string; key: string }
export function pilotClientConfig(input: { enabled?: string; origin?: string; key?: string; project?: string; fake?: string }): PilotClientConfig | null {
  if (input.enabled !== '1' || input.fake === '1' || input.project !== billingProjectRef || !input.key?.startsWith('sb_publishable_')) return null
  try {
    const u = new URL(input.origin ?? '')
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash
      || u.hostname === 'exe-staging-backend.onrender.com' || !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname)) return null
    return { origin: u.origin, authUrl: `https://${billingProjectRef}.supabase.co`, key: input.key }
  } catch { return null }
}
export type PilotOrder = { id: string; orderCode: number; status: 'creating'|'pending'|'review'|'paid'|'refunded'|'cancelled'|'failed'|'expired';
  checkoutUrl?: string; awaitingBackup: boolean; retryAfterMs: number }
export type PilotProduct = { amountVnd: number; purchasable: boolean; paymentMode?: 'test'|'live' }
const object = (x: unknown): Record<string,unknown> => { if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error('Phản hồi billing không hợp lệ.'); return x as Record<string,unknown> }
const array = (x: unknown): unknown[] => { if (!Array.isArray(x)) throw Error('Phản hồi billing không hợp lệ.'); return x }
export function parsePilotOrder(raw: unknown): PilotOrder {
  const r = object(raw)
  if (typeof r.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.id) || !Number.isSafeInteger(r.orderCode) || Number(r.orderCode)<=0
    || r.sku !== 'exe_premium_lifetime' || r.amountVnd !== 29000 || r.currency !== 'VND'
    || !['creating','pending','review','paid','refunded','cancelled','failed','expired'].includes(String(r.status)) || typeof r.awaitingBackup !== 'boolean'
    || typeof r.retryAfterMs !== 'number' || !Number.isFinite(r.retryAfterMs) || r.retryAfterMs < 0 || r.retryAfterMs > 86400000) throw Error('Đơn billing không hợp lệ.')
  let checkoutUrl: string | undefined
  if (r.checkoutUrl !== undefined) {
    if(r.status!=='pending'||r.awaitingBackup)throw Error('Checkout không còn khả dụng.')
    const u = new URL(String(r.checkoutUrl))
    if (u.origin !== 'https://pay.payos.vn' || !/^\/web\/[A-Za-z0-9_-]{1,64}$/.test(u.pathname) || u.username || u.password || u.search || u.hash) throw Error('Checkout chưa được xác minh.')
    checkoutUrl = u.href
  }
  return { id: r.id, orderCode: Number(r.orderCode), status: r.status as PilotOrder['status'], awaitingBackup: r.awaitingBackup,
    retryAfterMs: r.retryAfterMs, ...(checkoutUrl ? { checkoutUrl } : {}) }
}
export function createPilotApi(config: PilotClientConfig, token: () => Promise<string>, send: typeof fetch = fetch) {
  // Validate public config once; never accept arbitrary origin supplied by a checkout redirect.
  if (!pilotClientConfig({ enabled: '1', origin: config.origin, key: config.key, project: billingProjectRef }) || config.authUrl !== `https://${billingProjectRef}.supabase.co`) throw Error('Billing project không hợp lệ.')
  const lifetime = new AbortController()
  async function request(path: string, body?: object, key?: string) {
    if (lifetime.signal.aborted) throw Error('Tài khoản billing đã thay đổi.')
    const pending = new AbortController(), cancel = () => pending.abort()
    lifetime.signal.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, 15000)
    try {
      const bearer = await token()
      if (lifetime.signal.aborted) throw Error('Tài khoản billing đã thay đổi.')
      const res = await send(config.origin + '/v1/billing/' + path, { method: body === undefined ? 'GET' : 'POST', signal: pending.signal,
        headers: { Authorization: 'Bearer ' + bearer, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'Idempotency-Key': key } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) })
      if (!res.ok) throw Error(res.status === 401 ? 'Phiên billing hết hạn. Đăng nhập lại tài khoản billing.' : 'Chưa xác nhận được đơn. Giữ đơn hiện có và kiểm tra lại.')
      return object(await res.json())
    } finally { clearTimeout(timer); lifetime.signal.removeEventListener('abort', cancel) }
  }
  return {
    async products(): Promise<PilotProduct[]> {
      return array((await request('products')).products).map(x => {
        const p = object(x)
        if (p.sku !== 'exe_premium_lifetime' || p.amountVnd !== 29000 || p.currency !== 'VND' || p.environment !== 'pilot' || typeof p.purchasable !== 'boolean') throw Error('Catalog billing không hợp lệ.')
        if(p.paymentMode!==undefined&&p.paymentMode!=='test'&&p.paymentMode!=='live')throw Error('Môi trường billing không hợp lệ.')
        return { amountVnd: 29000, purchasable: p.purchasable, paymentMode: p.paymentMode }
      })
    },
    async orders() { return array((await request('orders?limit=10')).orders).map(parsePilotOrder) },
    async entitlements(): Promise<Feature[]> {
      const rights: Feature[] = []
      for (const input of array((await request('entitlements/me')).entitlements)) {
        const e = object(input)
        if (e.sku !== 'exe_premium_lifetime' || e.environment !== 'pilot' || !['active','revoked'].includes(String(e.status))) throw Error('Entitlement không hợp lệ.')
        const codes = array(e.featureCodes)
        if (codes.some(c => !features.includes(c as Feature))) throw Error('Entitlement không hợp lệ.')
        if (e.status === 'active') rights.push(...codes as Feature[])
      }
      return [...new Set(rights)]
    },
    async buy(key: string) {
      const r = await request('orders', { sku: 'exe_premium_lifetime', catalogVersion: 1 }, key)
      if (r.kind === 'alreadyOwned') return { kind: 'alreadyOwned' as const }
      if (r.kind !== 'order') throw Error('Đơn billing không hợp lệ.')
      return { kind: 'order' as const, order: parsePilotOrder(r.order) }
    },
    async reconcile(id: string) { return parsePilotOrder((await request('orders/' + encodeURIComponent(id) + '/reconcile', {})).order) },
    async authorize(feature: Feature) {
      const r = await request('authorize', { feature })
      if (r.authorized !== true || r.feature !== feature || r.environment !== 'pilot') throw Error('Chưa xác minh quyền Premium.')
      return true
    },
    close() { lifetime.abort() },
  }
}
export type PilotApi = ReturnType<typeof createPilotApi>
