import { createHash, randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { ApiError } from '../errors.ts'
import { pilotProduct, type PilotConfig } from './pilot-config.ts'
import { PilotProviderUnavailable, PilotRegistrationProbe } from './pilot-provider.ts'
import {PilotWebhookRejection} from './pilot-webhook-diagnostics.ts'
import type { PaymentProvider, Settlement } from './provider.ts'

type Row = { id: string; user_id: string | null; order_code: string; channel: string; status: string;
  link_id: string | null; checkout_url: string | null; currency_verified: boolean; released: boolean;
  fulfilled_at: Date | null; receipt_key: string | null; next_check_at: Date | null; check_count: number; check_token: string | null }
type Settings = { project_ref: string; issuer: string; channel: string; epoch: string; purchases_enabled: boolean; attempts_used: number }
const missing = () => new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found')
const unavailable = () => new ApiError(503, 'BILLING_PENDING', 'Confirmation unavailable; preserve the existing order')
export type PilotOrder = { id: string; orderCode: number; sku: string; amountVnd: number; currency: string;
  status: string; checkoutUrl?: string; awaitingBackup: boolean; retryAfterMs: number }

/** Reader and fulfillment connections have different DB roles. No game database dependency. */
export class PilotBilling {
  private readonly reader: Pool
  private readonly writer: Pool
  private readonly cfg: PilotConfig
  private readonly provider: PaymentProvider
  constructor(reader: Pool, writer: Pool, cfg: PilotConfig, provider: PaymentProvider) {
    if (provider.channel !== cfg.channel) throw unavailable()
    this.reader = reader; this.writer = writer; this.cfg = cfg; this.provider = provider
  }
  private async tx<T>(pool: Pool, work: (c: PoolClient) => Promise<T>, owner?: string) {
    const c = await pool.connect()
    try {
      const role = (await c.query<{ role: string }>('SELECT current_user AS role')).rows[0].role
      if (role !== (pool === this.reader ? 'exe_billing_api' : 'exe_billing_fulfillment')) throw unavailable()
      await c.query('BEGIN')
      await c.query("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='5s'")
      if (owner) await c.query("SELECT set_config('exe.billing_owner',$1,true)", [owner])
      const result = await work(c); await c.query('COMMIT'); return result
    } catch (e) { await c.query('ROLLBACK'); throw e } finally { c.release() }
  }
  private async settings(c: PoolClient) {
    const s = (await c.query<Settings>('SELECT * FROM billing_pilot.settings WHERE id=true')).rows[0]
    if (!s || s.project_ref !== this.cfg.projectRef || s.issuer !== this.cfg.issuer || s.channel !== this.cfg.channel || Number(s.epoch) !== this.cfg.epoch) throw unavailable()
    return s
  }
  private dto(r: Row): PilotOrder {
    const released = r.released || this.cfg.checkoutPolicy === 'independent_internal'
    return { id: r.id, orderCode: Number(r.order_code), sku: pilotProduct.sku, amountVnd: 29000, currency: 'VND', status: r.status,
      ...(released && r.status === 'pending' && r.checkout_url ? { checkoutUrl: r.checkout_url } : {}),
      awaitingBackup: !released && ['creating','pending'].includes(r.status), retryAfterMs: Math.min(86400000, Math.max(0, (r.next_check_at?.getTime() ?? 0) - Date.now())) }
  }
  async ready() {
    await this.tx(this.writer, async c => { await this.settings(c) })
    return this.tx(this.reader, async c => { await this.settings(c); return { status: 'ready' } })
  }
  async products(owner: string) {
    return this.tx(this.reader, async c => {
      const s = await this.settings(c), buyer = await c.query('SELECT slot FROM billing_pilot.buyers WHERE user_id=$1', [owner])
      return { products: [{ ...pilotProduct, environment: 'pilot', paymentMode: this.cfg.mode === 'mock' ? 'test' : 'live', purchasable: this.cfg.allowPurchases && s.purchases_enabled && !!buyer.rowCount && s.attempts_used < 2 }] }
    }, owner)
  }
  async orders(owner: string, after?: string, limit = 10) {
    return this.tx(this.reader, async c => {
      await this.settings(c)
      return { orders: (await c.query<Row>('SELECT * FROM billing_pilot.orders WHERE user_id=$1 AND ($2::uuid IS NULL OR id>$2) ORDER BY id LIMIT $3', [owner, after ?? null, Math.max(1,Math.min(limit,10))])).rows.map(r => this.dto(r)) }
    }, owner)
  }
  async order(owner: string, id: string) {
    return this.tx(this.reader, async c => {
      await this.settings(c)
      const row = (await c.query<Row>('SELECT * FROM billing_pilot.orders WHERE id=$1 AND user_id=$2', [id, owner])).rows[0]
      if (!row) throw missing()
      return { order: this.dto(row) }
    }, owner)
  }
  async entitlements(owner: string) {
    return this.tx(this.reader, async c => {
      await this.settings(c)
      const rows = await c.query<{ status: string }>('SELECT status FROM billing_pilot.entitlements WHERE user_id=$1', [owner])
      return { entitlements: rows.rows.map(r => ({ sku: pilotProduct.sku, status: r.status, environment: 'pilot', featureCodes: [...pilotProduct.featureCodes] })) }
    }, owner)
  }
  async authorize(owner: string, feature: string) {
    if (!pilotProduct.featureCodes.includes(feature) || !(await this.entitlements(owner)).entitlements.some(e => e.status === 'active')) throw new ApiError(403, 'PREMIUM_REQUIRED', 'Verified Premium entitlement required')
    return { authorized: true, feature, environment: 'pilot' }
  }
  async create(owner: string, key: string): Promise<{ kind: 'order'; order: PilotOrder } | { kind: 'alreadyOwned'; order?: undefined }> {
    const claim = await this.tx(this.writer, async c => {
      // Lock serializes both pilot caps and ambiguous creation claims before any provider IO.
      await c.query('SELECT id FROM billing_pilot.settings WHERE id=true FOR UPDATE')
      const s = await this.settings(c)
      const prior = (await c.query<Row & { idempotency_key: string }>('SELECT * FROM billing_pilot.orders WHERE user_id=$1', [owner])).rows[0]
      if (prior) {
        if (prior.status === 'paid') return { owned: true } as const
        if (prior.idempotency_key !== key) throw new ApiError(409, 'BILLING_ORDER_PENDING', 'Restore the existing pilot order')
        return { row: prior, fresh: false } as const
      }
      const buyer = (await c.query<{ slot: number }>('SELECT slot FROM billing_pilot.buyers WHERE user_id=$1', [owner])).rows[0]
      if (!buyer) throw new ApiError(403, 'PILOT_ALLOWLIST_REQUIRED', 'Purchase is limited to admitted pilot accounts')
      if (!this.cfg.allowPurchases || !s.purchases_enabled) throw new ApiError(503, 'PURCHASES_PAUSED', 'New purchases are paused; existing rights remain available')
      if (s.attempts_used >= 2) throw new ApiError(409, 'PILOT_CAP_REACHED', 'Pilot checkout limit reached')
      const { rows: [row] } = await c.query<Row>(`INSERT INTO billing_pilot.orders(id,user_id,slot,epoch,order_code,channel,idempotency_key,status)
        VALUES($1,$2,$3,$4,$5,$6,$7,'creating') RETURNING *`, [randomUUID(), owner, buyer.slot, this.cfg.epoch, this.cfg.epoch * 10 + buyer.slot, this.cfg.channel, key])
      await c.query('UPDATE billing_pilot.settings SET attempts_used=attempts_used+1 WHERE id=true')
      return { row, fresh: true } as const
    })
    if ('owned' in claim) return { kind: 'alreadyOwned' }
    if (claim.fresh) {
      try {
        const checkout = await this.provider.createCheckout({ id: claim.row.id, orderCode: Number(claim.row.order_code), ...pilotProduct })
        await this.tx(this.writer, async c => {
          const row = (await c.query<Row>('SELECT * FROM billing_pilot.orders WHERE id=$1 FOR UPDATE', [claim.row.id])).rows[0]
          if (checkout.channel !== row.channel || checkout.orderCode !== Number(row.order_code) || (row.link_id && row.link_id !== checkout.linkId)) throw unavailable()
          await c.query(`UPDATE billing_pilot.orders SET link_id=$2,checkout_url=$3,currency_verified=true,
            status=CASE WHEN status='creating' THEN 'pending' ELSE status END WHERE id=$1`, [row.id, checkout.linkId, checkout.checkoutUrl])
        })
      } catch { /* Durable creating claim is intentionally not retried; recover with signed proof. */ }
    }
    return { kind: 'order', ...(await this.order(owner, claim.row.id)) }
  }
  private async store(proof: Settlement) {
    if (proof.channel !== this.cfg.channel || proof.amountVnd !== 29000 || proof.currency !== 'VND') throw unavailable()
    // Currency provenance differs across webhook/GET. Dedupe the same financial fact across both.
    const normalized = { channel: proof.channel, orderCode: proof.orderCode, linkId: proof.linkId, amountVnd: proof.amountVnd, currency: proof.currency, reference: proof.reference }
    const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex'), key = proof.channel + ':' + proof.reference
    await this.tx(this.writer, async c => {
      await this.settings(c)
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended('pilot-inbox',0))")
      const prior = (await c.query<{ proof_hash: string }>('SELECT proof_hash FROM billing_pilot.inbox WHERE event_key=$1', [key])).rows[0]
      if (prior) { if (prior.proof_hash !== hash) throw new ApiError(409, 'PROOF_CONFLICT', 'Conflicting provider reference'); return }
      if ((await c.query<{ n: number }>('SELECT count(*)::int n FROM billing_pilot.inbox')).rows[0].n >= 32) throw unavailable()
      await c.query('INSERT INTO billing_pilot.inbox(event_key,channel,reference,order_code,proof,proof_hash) VALUES($1,$2,$3,$4,$5,$6)', [key, proof.channel, proof.reference, proof.orderCode, JSON.stringify(proof), hash])
    })
    return key
  }
  private async settle(key: string) {
    await this.tx(this.writer, async c => {
      await this.settings(c)
      const event = (await c.query<{ proof: Settlement; state: string }>('SELECT proof,state FROM billing_pilot.inbox WHERE event_key=$1', [key])).rows[0]
      if (!event || event.state !== 'pending') return
      const p = event.proof
      const row = (await c.query<Row>('SELECT * FROM billing_pilot.orders WHERE channel=$1 AND order_code=$2 FOR UPDATE', [p.channel, p.orderCode])).rows[0]
      if (!row || !row.user_id) return
      // The order lock is shared by webhook and reconciliation, even for different references.
      if (row.fulfilled_at) { await c.query('UPDATE billing_pilot.inbox SET state=$2 WHERE event_key=$1', [key, row.receipt_key === key ? 'processed' : 'review']); return }
      if ((row.link_id && row.link_id !== p.linkId) || row.status === 'refunded') {
        await c.query("UPDATE billing_pilot.inbox SET state='review' WHERE event_key=$1", [key]); return
      }
      await c.query('INSERT INTO billing_pilot.receipts(event_key,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [key, row.id])
      await c.query("UPDATE billing_pilot.orders SET status='paid',fulfilled_at=now(),receipt_key=$2,link_id=$3,currency_verified=true WHERE id=$1", [row.id, key, p.linkId])
      await c.query('INSERT INTO billing_pilot.entitlements(user_id,sku,source_order_id) VALUES($1,$2,$3)', [row.user_id, pilotProduct.sku, row.id])
      await c.query("UPDATE billing_pilot.inbox SET state='processed' WHERE event_key=$1", [key])
    })
  }
  async webhook(body: unknown) {
    let proof: Settlement
    try { proof = await this.provider.verifyWebhook(body) } catch (e) {
      if (e instanceof PilotRegistrationProbe) return { accepted: true, ignored: true }
      if(e instanceof PilotWebhookRejection)throw e
      throw new ApiError(400, 'INVALID_PROVIDER_PROOF', 'Payment proof could not be verified')
    }
    const key = await this.store(proof)
    // ACK may follow durable inbox commit. Failed processing is recovered by the next owner request.
    try { await this.settle(key) } catch { return { accepted: true, pending: true } }
    return { accepted: true }
  }
  async reconcile(owner: string, id: string) {
    await this.order(owner, id) // RLS ownership first, before any provider lookup.
    const pending = await this.tx(this.writer, async c => (await c.query<{ event_key: string }>(`SELECT i.event_key FROM billing_pilot.inbox i
      JOIN billing_pilot.orders o ON o.channel=i.channel AND o.order_code=i.order_code WHERE o.id=$1 AND o.user_id=$2 AND i.state='pending' LIMIT 32`, [id, owner])).rows)
    for (const event of pending) await this.settle(event.event_key)
    const claim = await this.tx(this.writer, async c => {
      await this.settings(c)
      const r = (await c.query<Row & { lease_until: Date | null }>('SELECT * FROM billing_pilot.orders WHERE id=$1 AND user_id=$2 FOR UPDATE', [id, owner])).rows[0]
      if (!r) throw missing()
      if (r.fulfilled_at || (r.next_check_at && r.next_check_at.getTime() > Date.now()) || (r.lease_until && r.lease_until.getTime() > Date.now())) return null
      const token = randomUUID()
      await c.query("UPDATE billing_pilot.orders SET check_token=$2,lease_until=now()+interval '15 seconds',check_count=check_count+1 WHERE id=$1", [id, token])
      return { row: r, token }
    })
    if (claim) {
      let delay = Math.min(60000, 5000 * 2 ** Math.min(claim.row.check_count, 4))
      try {
        const result = await this.provider.getPayment({ id, orderCode: Number(claim.row.order_code), ...pilotProduct,
          ...(claim.row.link_id ? { linkId: claim.row.link_id } : {}), ...(claim.row.currency_verified ? { currencyEvidence: 'signed_checkout' as const } : {}) })
        if (result.settled && result.proof) await this.settle(await this.store(result.proof))
        else if (['cancelled','failed','expired'].includes(result.reason)) await this.writer.query(
          "UPDATE billing_pilot.orders SET status=$3 WHERE id=$1 AND fulfilled_at IS NULL AND status<>'refunded' AND check_token=$2", [id, claim.token, result.reason])
        else if (result.reason === 'review') await this.writer.query("UPDATE billing_pilot.orders SET status='review' WHERE id=$1 AND fulfilled_at IS NULL AND check_token=$2", [id, claim.token])
      } catch (e) { if (e instanceof PilotProviderUnavailable) delay = Math.max(delay, e.retryAfterMs) }
      finally {
        await this.writer.query("UPDATE billing_pilot.orders SET lease_until=NULL,check_token=NULL,next_check_at=now()+($3::int*interval '1 millisecond') WHERE id=$1 AND check_token=$2", [id, claim.token, delay])
      }
    }
    return this.order(owner, id)
  }
}
