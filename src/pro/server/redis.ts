import {
  PAID_ORDER_TTL_SECONDS,
  PENDING_ORDER_TTL_SECONDS,
  isSupabaseServerConfigured,
  type ProServerConfig,
} from './config.ts'
import { SupabaseProOrderStore, type ProUserEntitlement } from './supabase.ts'

export type ProOrderStatus = 'pending' | 'paid' | 'expired' | 'underpaid'

export interface ProOrderRecord {
  orderCode: string
  userId?: string | null
  planId: 'playboard-pro'
  amountVnd: number
  paidAmountVnd?: number
  status: ProOrderStatus
  createdAt: number
  expiresAt: number
  paidAt?: number
  licenseToken?: string
  licenseExpiresAt?: number
  transactionId?: string
  provider?: 'sepay' | 'casso'
}

export interface RateLimitDecision {
  allowed: boolean
  retryAfterSeconds: number
}

export interface SettlementInput { orderCode:string; userId:string; txKey:string; amountVnd:number; now:number; token:string; expiresAt:number }
export type SettlementResult = 'paid' | 'duplicate' | 'underpaid' | 'ignored'
export interface ProOrderStore {
  settlePayment?(input: SettlementInput): Promise<SettlementResult>
  getOrder(orderCode: string): Promise<ProOrderRecord | null>
  saveOrder(record: ProOrderRecord, ttlSeconds?: number): Promise<void>
  hasProcessedTransaction(txKey: string): Promise<boolean>
  markTransactionProcessed(txKey: string, orderCode: string, ttlSeconds?: number): Promise<void>
  checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision>
  getUserEntitlement?(userId: string): Promise<ProUserEntitlement | null>
  saveUserEntitlement?(entitlement: ProUserEntitlement): Promise<void>
}

interface MemoryEntry<T> {
  value: T
  expiresAt: number
}

export class MemoryProOrderStore implements ProOrderStore {
  private readonly orders = new Map<string, MemoryEntry<ProOrderRecord>>()
  private readonly processedTxs = new Map<string, MemoryEntry<string>>()
  private readonly userEntitlements = new Map<string, ProUserEntitlement>()
  private readonly rates = new Map<string, { count: number; resetAt: number }>()
  private readonly nowFn: () => number

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn
  }

  // No await between read/check/write: one atomic in-memory critical section for offline tests.
  async settlePayment(i: SettlementInput): Promise<SettlementResult> {
    const entry=this.orders.get(i.orderCode), o=entry?.value
    if (this.processedTxs.has(i.txKey)) {
      if(this.processedTxs.get(i.txKey)?.value !== i.orderCode) throw Error('TRANSACTION_REUSE')
      return 'duplicate'
    }
    if (!o || !o.userId || o.userId!==i.userId || o.amountVnd!==29000 || o.expiresAt<=i.now || i.amountVnd>29000) return 'ignored'
    if(o.status==='paid') return 'duplicate'
    const paid=i.amountVnd===29000
    this.orders.set(i.orderCode,{value:{...o,status:paid?'paid':'underpaid',paidAmountVnd:i.amountVnd,transactionId:i.txKey,provider:'sepay',...(paid?{paidAt:i.now,licenseToken:i.token,licenseExpiresAt:i.expiresAt}:{})},expiresAt:i.now+PAID_ORDER_TTL_SECONDS*1000})
    this.processedTxs.set(i.txKey,{value:i.orderCode,expiresAt:i.now+PAID_ORDER_TTL_SECONDS*1000})
    if(paid){const old=this.userEntitlements.get(i.userId);if(!old||old.expiresAt<=i.expiresAt)this.userEntitlements.set(i.userId,{userId:i.userId,orderCode:i.orderCode,token:i.token,expiresAt:i.expiresAt})}
    return paid?'paid':'underpaid'
  }

  async getOrder(orderCode: string): Promise<ProOrderRecord | null> {
    const entry = this.orders.get(orderCode)
    if (!entry) return null
    if (entry.expiresAt <= this.nowFn()) {
      this.orders.delete(orderCode)
      return null
    }
    return { ...entry.value }
  }

  async saveOrder(record: ProOrderRecord, ttlSeconds = PENDING_ORDER_TTL_SECONDS): Promise<void> {
    this.orders.set(record.orderCode, {
      value: { ...record },
      expiresAt: this.nowFn() + ttlSeconds * 1000,
    })
  }

  async hasProcessedTransaction(txKey: string): Promise<boolean> {
    const entry = this.processedTxs.get(txKey)
    if (!entry) return false
    if (entry.expiresAt <= this.nowFn()) {
      this.processedTxs.delete(txKey)
      return false
    }
    return true
  }

  async markTransactionProcessed(
    txKey: string,
    orderCode: string,
    ttlSeconds = PAID_ORDER_TTL_SECONDS,
  ): Promise<void> {
    this.processedTxs.set(txKey, {
      value: orderCode,
      expiresAt: this.nowFn() + ttlSeconds * 1000,
    })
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
    const existing = this.userEntitlements.get(userId)
    return existing ? { ...existing } : null
  }

  async saveUserEntitlement(entitlement: ProUserEntitlement): Promise<void> {
    const existing = this.userEntitlements.get(entitlement.userId)
    if (existing && existing.expiresAt > entitlement.expiresAt) return
    this.userEntitlements.set(entitlement.userId, { ...entitlement })
  }
}

export class UpstashRedisStore implements ProOrderStore {
  private readonly baseUrl: string
  private readonly token: string

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.token = token
  }

  private async runCommand<T>(command: string[]): Promise<T> {
    const res = await fetch(this.baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
    })
    if (!res.ok) {
      throw new Error(`Upstash Redis error: ${res.status}`)
    }
    const data = (await res.json()) as { result: T; error?: string }
    if (data.error) throw new Error(data.error)
    return data.result
  }

  private async runPipeline(commands: string[][]): Promise<Array<{ result: unknown; error?: string }>> {
    const res = await fetch(`${this.baseUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    })
    if (!res.ok) {
      throw new Error(`Upstash pipeline error: ${res.status}`)
    }
    return (await res.json()) as Array<{ result: unknown; error?: string }>
  }

  async getOrder(orderCode: string): Promise<ProOrderRecord | null> {
    const raw = await this.runCommand<string | null>(['GET', `pb:pro:order:${orderCode}`])
    if (!raw) return null
    try {
      return JSON.parse(raw) as ProOrderRecord
    } catch {
      return null
    }
  }

  async saveOrder(record: ProOrderRecord, ttlSeconds = PENDING_ORDER_TTL_SECONDS): Promise<void> {
    await this.runCommand([
      'SET',
      `pb:pro:order:${record.orderCode}`,
      JSON.stringify(record),
      'EX',
      String(Math.max(60, Math.round(ttlSeconds))),
    ])
  }

  async hasProcessedTransaction(txKey: string): Promise<boolean> {
    const val = await this.runCommand<string | null>(['GET', `pb:pro:tx:${txKey}`])
    return val !== null
  }

  async markTransactionProcessed(
    txKey: string,
    orderCode: string,
    ttlSeconds = PAID_ORDER_TTL_SECONDS,
  ): Promise<void> {
    await this.runCommand([
      'SET',
      `pb:pro:tx:${txKey}`,
      orderCode,
      'EX',
      String(Math.max(60, Math.round(ttlSeconds))),
    ])
  }

  async checkRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitDecision> {
    const redisKey = `pb:pro:rl:${key}`
    const results = await this.runPipeline([
      ['INCR', redisKey],
      ['TTL', redisKey],
    ])
    const count = Number(results[0]?.result ?? 1)
    let ttl = Number(results[1]?.result ?? -1)
    if (count === 1 || ttl < 0) {
      await this.runCommand(['EXPIRE', redisKey, String(windowSeconds)])
      ttl = windowSeconds
    }
    if (count > limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, ttl) }
    }
    return { allowed: true, retryAfterSeconds: 0 }
  }
}

let sharedDevMemoryStore: MemoryProOrderStore | null = null

export function createOrderStore(config: ProServerConfig): {
  store: ProOrderStore | null
  persistent: boolean
} {
  if (isSupabaseServerConfigured(config)) {
    return {
      store: new SupabaseProOrderStore(config.supabaseUrl, config.supabaseServiceRoleKey),
      persistent: true,
    }
  }
  if (config.upstashUrl && config.upstashToken) {
    return {
      store: new UpstashRedisStore(config.upstashUrl, config.upstashToken),
      persistent: true,
    }
  }
  if (!config.isProduction) {
    if (!sharedDevMemoryStore) sharedDevMemoryStore = new MemoryProOrderStore()
    return { store: sharedDevMemoryStore, persistent: false }
  }
  return { store: null, persistent: false }
}
