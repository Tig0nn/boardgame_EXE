import { isSupabaseServerConfigured, type ProServerConfig } from './config.ts'
import type { ProOrderRecord, ProOrderStatus, ProOrderStore, RateLimitDecision, SettlementInput, SettlementResult } from './redis.ts'

export interface ProUserEntitlement {
  userId: string
  orderCode: string
  token: string
  expiresAt: number
}

export interface VerifiedSupabaseUser {
  id: string
  email?: string
}

interface SupabaseProOrderRow {
  order_code: string
  user_id: string | null
  plan_id: string
  amount_vnd: number
  paid_amount_vnd: number | null
  status: string
  created_at: number
  expires_at: number
  paid_at: number | null
  license_token: string | null
  license_expires_at: number | null
  transaction_id: string | null
  provider: string | null
}

interface SupabaseEntitlementRow {
  user_id: string
  order_code: string
  license_token: string
  expires_at: number
}

function toOrderRow(record: ProOrderRecord): SupabaseProOrderRow {
  return {
    order_code: record.orderCode,
    user_id: record.userId ? record.userId : null,
    plan_id: record.planId,
    amount_vnd: record.amountVnd,
    paid_amount_vnd: typeof record.paidAmountVnd === 'number' ? record.paidAmountVnd : null,
    status: record.status,
    created_at: record.createdAt,
    expires_at: record.expiresAt,
    paid_at: typeof record.paidAt === 'number' ? record.paidAt : null,
    license_token: record.licenseToken ?? null,
    license_expires_at: typeof record.licenseExpiresAt === 'number' ? record.licenseExpiresAt : null,
    transaction_id: record.transactionId ?? null,
    provider: record.provider ?? null,
  }
}

function fromOrderRow(row: SupabaseProOrderRow): ProOrderRecord {
  const status = (
    row.status === 'paid' ||
    row.status === 'underpaid' ||
    row.status === 'expired' ||
    row.status === 'pending'
      ? row.status
      : 'pending'
  ) as ProOrderStatus

  return {
    orderCode: row.order_code,
    ...(row.user_id ? { userId: row.user_id } : {}),
    planId: 'playboard-pro',
    amountVnd: Number(row.amount_vnd),
    ...(typeof row.paid_amount_vnd === 'number' ? { paidAmountVnd: Number(row.paid_amount_vnd) } : {}),
    status,
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    ...(typeof row.paid_at === 'number' ? { paidAt: Number(row.paid_at) } : {}),
    ...(row.license_token ? { licenseToken: row.license_token } : {}),
    ...(typeof row.license_expires_at === 'number'
      ? { licenseExpiresAt: Number(row.license_expires_at) }
      : {}),
    ...(row.transaction_id ? { transactionId: row.transaction_id } : {}),
    ...(row.provider === 'sepay' || row.provider === 'casso' ? { provider: row.provider } : {}),
  }
}

export class SupabaseProOrderStore implements ProOrderStore {
  private readonly baseUrl: string
  private readonly serviceRoleKey: string
  private readonly fetchFn: typeof fetch
  private readonly rates = new Map<string, { count: number; resetAt: number }>()
  private readonly nowFn: () => number

  constructor(
    baseUrl: string,
    serviceRoleKey: string,
    fetchFn: typeof fetch = globalThis.fetch,
    nowFn: () => number = () => Date.now(),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.serviceRoleKey = serviceRoleKey
    this.fetchFn = fetchFn
    this.nowFn = nowFn
  }

  private headers(prefer?: string): Record<string, string> {
    return {
      apikey: this.serviceRoleKey,
      Authorization: `Bearer ${this.serviceRoleKey}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    }
  }

  async rpc<T>(name: string, input: Record<string, unknown>): Promise<T> {
    const res=await this.fetchFn(this.baseUrl+'/rest/v1/rpc/'+name,{method:'POST',headers:this.headers(),body:JSON.stringify(input)})
    if(!res.ok) throw Error('Supabase RPC refused: '+res.status)
    return await res.json() as T
  }

  async settlePayment(i: SettlementInput): Promise<SettlementResult> {
    return this.rpc<SettlementResult>('pro_settle_sepay',{p_order:i.orderCode,p_user:i.userId,p_tx:i.txKey,p_amount:i.amountVnd,p_token:i.token,p_issued:i.now,p_expires:i.expiresAt})
  }

  async getOrder(orderCode: string): Promise<ProOrderRecord | null> {
    const query = `order_code=eq.${encodeURIComponent(orderCode)}&limit=1`
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_orders?${query}`, {
      method: 'GET',
      headers: this.headers(),
    })
    if (!res.ok) {
      throw new Error(`Supabase getOrder error: ${res.status}`)
    }
    const rows = (await res.json()) as SupabaseProOrderRow[]
    return rows.length > 0 ? fromOrderRow(rows[0]) : null
  }

  async saveOrder(record: ProOrderRecord): Promise<void> {
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_orders?on_conflict=order_code`, {
      method: 'POST',
      headers: this.headers('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(toOrderRow(record)),
    })
    if (!res.ok) {
      throw new Error(`Supabase saveOrder error: ${res.status}`)
    }
  }

  async hasProcessedTransaction(txKey: string): Promise<boolean> {
    const query = `tx_key=eq.${encodeURIComponent(txKey)}&select=tx_key&limit=1`
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_processed_txs?${query}`, {
      method: 'GET',
      headers: this.headers(),
    })
    if (!res.ok) {
      throw new Error(`Supabase hasProcessedTransaction error: ${res.status}`)
    }
    const rows = (await res.json()) as Array<{ tx_key: string }>
    return rows.length > 0
  }

  async markTransactionProcessed(txKey: string, orderCode: string): Promise<void> {
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_processed_txs?on_conflict=tx_key`, {
      method: 'POST',
      headers: this.headers('resolution=ignore-duplicates,return=minimal'),
      body: JSON.stringify({
        tx_key: txKey,
        order_code: orderCode,
        created_at: this.nowFn(),
      }),
    })
    if (!res.ok) {
      throw new Error(`Supabase markTransactionProcessed error: ${res.status}`)
    }
  }

  async checkRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitDecision> {
    const now = this.nowFn()
    const current = this.rates.get(key)
    if (!current || current.resetAt <= now) {
      this.rates.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
      return { allowed: true, retryAfterSeconds: 0 }
    }
    if (current.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      }
    }
    current.count += 1
    return { allowed: true, retryAfterSeconds: 0 }
  }

  async getUserEntitlement(userId: string): Promise<ProUserEntitlement | null> {
    const query = `user_id=eq.${encodeURIComponent(userId)}&limit=1`
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_entitlements?${query}`, {
      method: 'GET',
      headers: this.headers(),
    })
    if (!res.ok) {
      throw new Error(`Supabase getUserEntitlement error: ${res.status}`)
    }
    const rows = (await res.json()) as SupabaseEntitlementRow[]
    if (rows.length === 0) return null
    const row = rows[0]
    return {
      userId: row.user_id,
      orderCode: row.order_code,
      token: row.license_token,
      expiresAt: Number(row.expires_at),
    }
  }

  async saveUserEntitlement(entitlement: ProUserEntitlement): Promise<void> {
    const existing = await this.getUserEntitlement(entitlement.userId)
    if (existing && existing.expiresAt > entitlement.expiresAt) {
      return
    }
    const res = await this.fetchFn(`${this.baseUrl}/rest/v1/pro_entitlements?on_conflict=user_id`, {
      method: 'POST',
      headers: this.headers('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify({
        user_id: entitlement.userId,
        order_code: entitlement.orderCode,
        license_token: entitlement.token,
        expires_at: entitlement.expiresAt,
        updated_at: new Date(this.nowFn()).toISOString(),
      }),
    })
    if (!res.ok) {
      throw new Error(`Supabase saveUserEntitlement error: ${res.status}`)
    }
  }
}

export async function verifySupabaseUserToken(
  accessToken: string | undefined | null,
  config: ProServerConfig,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<VerifiedSupabaseUser | null> {
  if (!accessToken || typeof accessToken !== 'string') return null
  const token = accessToken.trim()
  if (!token || !isSupabaseServerConfigured(config)) return null

  try {
    const res = await fetchFn(`${config.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: config.supabaseServiceRoleKey,
        Authorization: `Bearer ${token}`,
      },
    })
    if (!res.ok) return null
    const data = (await res.json()) as { id?: unknown; email?: unknown; is_anonymous?: boolean }
    if (typeof data.id !== 'string' || data.id.length === 0 || data.is_anonymous === true) return null
    return {
      id: data.id,
      ...(typeof data.email === 'string' ? { email: data.email } : {}),
    }
  } catch {
    return null
  }
}
