import { PayOS } from '@payos/node'
import { z } from 'zod'
import type { PilotConfig } from './pilot-config.ts'
import type { Checkout, PaymentBinding, PaymentObservation, PaymentProvider, ProviderOrder, Settlement } from './provider.ts'
import {parseRecipientBindings,orderRecipientBinding,recipientMatches,type PilotRecipientBinding} from './pilot-recipient.ts'
import {PilotWebhookRejection,webhookSchemaRejection,webhookSdkRejection,paidOrderBeneficiaryFlags} from './pilot-webhook-diagnostics.ts'

export type PilotCredentials = { clientId: string; apiKey: string; checksumKey: string; accountNumber: string; bin: string }
export class PilotRegistrationProbe extends Error {}
export class PilotProviderUnavailable extends Error {
  readonly retryAfterMs: number
  constructor(retryAfterMs = 5000) { super('Payment confirmation is temporarily unavailable'); this.retryAfterMs = retryAfterMs }
}
const code = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const link = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
const reference = z.string().min(1).max(128)
const checkoutShape = z.object({ orderCode: code, amount: z.literal(29000), currency: z.literal('VND'),
  paymentLinkId: link, accountNumber: z.string(), virtualAccountNumber:z.string().optional(), bin: z.string(), checkoutUrl: z.string().max(512), status: z.literal('PENDING') })
const webhookShape = z.object({ orderCode: code, amount: z.literal(29000), currency: z.literal('VND'),
  paymentLinkId: link, accountNumber: z.string(), virtualAccountNumber:z.string().nullable().optional(),bin:z.string().optional(), reference, code: z.literal('00') })
const paymentShape = z.object({ id: link, orderCode: code, amount: z.literal(29000),
  amountPaid: z.number().int().nonnegative(), amountRemaining: z.number().int().nonnegative(),
  status: z.enum(['PAID','PENDING','PROCESSING','UNDERPAID','EXPIRED','CANCELLED','FAILED']),
  transactions: z.array(z.object({ reference, amount: z.number().int().nonnegative(), accountNumber: z.string(),virtualAccountNumber:z.string().optional() })).max(100) })

/** Explicitly constructed only. Neither import nor constructor makes a provider request. */
export class PilotPayOSProvider implements PaymentProvider {
  readonly channel: string
  private readonly sdk: PayOS
  private readonly cfg: PilotConfig
  private readonly recipient: PilotCredentials
  private readonly recipientBindings:readonly PilotRecipientBinding[]
  private constructor(cfg: PilotConfig, credentials: PilotCredentials, transport?: typeof fetch,bindings:readonly PilotRecipientBinding[]=[]) {
    this.cfg = cfg; this.channel = cfg.channel; this.recipient = credentials
    this.recipientBindings=parseRecipientBindings(bindings,cfg,credentials)
    if (Object.values(credentials).some(v => !v || v.length > 512)) throw new PilotProviderUnavailable()
    this.sdk = new PayOS({ clientId: credentials.clientId, apiKey: credentials.apiKey, checksumKey: credentials.checksumKey,
      baseURL: cfg.mode === 'mock' ? 'https://offline-payos.invalid' : 'https://api-merchant.payos.vn',
      timeout: 4000, maxRetries: 0, logLevel: 'off', fetchOptions: { redirect: 'error' },
      ...(transport ? { fetch: async (input, init) => {
        if (new URL(String(input)).origin !== 'https://offline-payos.invalid') throw new PilotProviderUnavailable()
        return transport(input, init)
      } } : {}) })
  }
  static mock(cfg: PilotConfig, synthetic: PilotCredentials, transport: typeof fetch,bindings:readonly PilotRecipientBinding[]=[]) {
    if (cfg.mode !== 'mock' || typeof transport !== 'function') throw new PilotProviderUnavailable()
    return new PilotPayOSProvider(cfg, synthetic, transport,bindings)
  }
  /** Future deployment only: secrets must be injected by an approved server secret loader. */
  static live(cfg: PilotConfig, credentials: PilotCredentials,bindings:readonly PilotRecipientBinding[]=[]) {
    if (cfg.mode !== 'live' || cfg.projectRef !== 'whafkpoyjevhicmsfwtr') throw new PilotProviderUnavailable()
    return new PilotPayOSProvider(cfg, credentials,undefined,bindings)
  }
  private async bounded<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const cancel = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([work(cancel.signal), new Promise<never>((_, reject) => {
        timer = setTimeout(() => { cancel.abort(); reject(new PilotProviderUnavailable()) }, 4500)
      })])
    } catch (e) {
      if(e instanceof PilotWebhookRejection)throw e
      const upstream = e as { status?: number; headers?: Headers }
      const raw = upstream.status === 429 ? upstream.headers?.get?.('retry-after') : null
      const seconds = raw ? Number(raw) : NaN
      const delay = Number.isFinite(seconds) ? seconds*1000 : raw ? Date.parse(raw)-Date.now() : NaN
      throw new PilotProviderUnavailable(Number.isFinite(delay) ? Math.max(5000, Math.min(86400000, delay)) : 5000)
    } finally { if (timer) clearTimeout(timer) }
  }
  private order(o: ProviderOrder) {
    if (o.sku !== 'exe_premium_lifetime' || o.amountVnd !== 29000 || o.currency !== 'VND') throw new PilotProviderUnavailable()
    code.parse(o.orderCode)
  }
  async createCheckout(o: ProviderOrder): Promise<Checkout> {
    this.order(o)
    const raw = await this.bounded(signal => this.sdk.paymentRequests.create({ orderCode: o.orderCode, amount: 29000,
      description: 'EXE PREM', returnUrl: this.cfg.returnOrigin + '/billing/return', cancelUrl: this.cfg.returnOrigin + '/billing/cancel' }, { signal, maxRetries: 0 }))
    const p = checkoutShape.parse(raw), u = new URL(p.checkoutUrl)
    const binding=orderRecipientBinding(this.recipientBindings,p.orderCode,p.paymentLinkId)
    if (p.orderCode !== o.orderCode || !recipientMatches(p.accountNumber,p.virtualAccountNumber,this.recipient.accountNumber,binding) || p.bin !== this.recipient.bin
      || u.origin !== 'https://pay.payos.vn' || u.pathname !== '/web/' + p.paymentLinkId || u.username || u.password || u.search || u.hash) throw new PilotProviderUnavailable()
    return { channel: this.channel, linkId: p.paymentLinkId, orderCode: p.orderCode, amountVnd: 29000, currency: 'VND', currencyEvidence: 'signed_checkout', checkoutUrl: u.href }
  }
  async verifyWebhook(body: unknown): Promise<Settlement> {
    // Verify original parsed object before normalization; only the signed inner data is trusted.
    const parsedEnvelope = z.object({ data: z.record(z.string(), z.unknown()), signature: z.string().regex(/^[a-fA-F0-9]{64}$/),
      code: z.string(), desc: z.string(), success: z.boolean() }).safeParse(body)
    if(!parsedEnvelope.success)throw webhookSchemaRejection(parsedEnvelope.error,'envelope')
    let raw:Awaited<ReturnType<PayOS['webhooks']['verify']>>
    try{
      raw=await this.bounded(async()=>{
        try{return await this.sdk.webhooks.verify(parsedEnvelope.data as Parameters<PayOS['webhooks']['verify']>[0])}
        catch(e){throw webhookSdkRejection(e)}
      })
    }catch(e){
      if(e instanceof PilotWebhookRejection)throw e
      throw new PilotWebhookRejection('VERIFICATION_UNAVAILABLE','verification')
    }
    if (z.object({ orderCode: z.literal(123), amount: z.literal(3000), currency: z.literal('VND'), code: z.literal('00') }).safeParse(raw).success) throw new PilotRegistrationProbe()
    const parsed=webhookShape.safeParse(raw)
    if(!parsed.success)throw webhookSchemaRejection(parsed.error,'settlement_schema')
    const p=parsed.data
    let binding:ReturnType<typeof orderRecipientBinding>
    try{binding=orderRecipientBinding(this.recipientBindings,p.orderCode,p.paymentLinkId)}
    catch{throw new PilotWebhookRejection('BINDING_MISMATCH','binding',['orderCode','paymentLinkId'])}
    // SDK permits null for optional VA. Normalize only after verifying the
    // original signed object; the default bound-VA predicate remains unchanged.
    // PROPOSED: this paid order's genuine signed callback reports the exact
    // configured merchant primary and an explicitly empty optional VA.
    const paidOrderPrimaryEmptyVa=this.cfg.projectRef==='whafkpoyjevhicmsfwtr'
      &&this.cfg.epoch===20261202010743&&this.channel==='EXE_Premium_Lifetime'
      &&p.orderCode===202612020107431&&p.paymentLinkId==='40bea3189f4c448e951e4e42bdb4ad0b'
      &&binding?.projectRef===this.cfg.projectRef&&binding.channel===this.channel
      &&binding.orderCode===p.orderCode&&binding.linkId===p.paymentLinkId
      &&binding.primaryAccountNumber===this.recipient.accountNumber&&binding.bin===this.recipient.bin
      &&binding.amountVnd===29000&&binding.currency==='VND'
      &&p.accountNumber===binding.primaryAccountNumber&&p.virtualAccountNumber===''
    if (!recipientMatches(p.accountNumber,p.virtualAccountNumber??undefined,this.recipient.accountNumber,binding)&&!paidOrderPrimaryEmptyVa)throw new PilotWebhookRejection('RECIPIENT_MISMATCH','recipient',['accountNumber','virtualAccountNumber'],
      paidOrderBeneficiaryFlags(p,this.cfg.projectRef,this.channel,this.recipient.accountNumber,binding))
    if(p.bin!==undefined&&p.bin!==this.recipient.bin)throw new PilotWebhookRejection('BIN_MISMATCH','bin',['bin'])
    return { channel: this.channel, linkId: p.paymentLinkId, orderCode: p.orderCode, amountVnd: 29000,
      currency: 'VND', currencyEvidence: 'signed_webhook', reference: p.reference }
  }
  async getPayment(o: PaymentBinding): Promise<PaymentObservation> {
    this.order(o)
    const raw = await this.bounded(signal => o.linkId ? this.sdk.paymentRequests.get(o.linkId, { signal, maxRetries: 0 }) : this.sdk.paymentRequests.get(o.orderCode, { signal, maxRetries: 0 }))
    if ('currency' in raw && raw.currency !== 'VND') throw new PilotProviderUnavailable()
    const p = paymentShape.parse(raw)
    const binding=orderRecipientBinding(this.recipientBindings,p.orderCode,p.id)
    if (p.orderCode !== o.orderCode || (o.linkId && p.id !== o.linkId)) throw new PilotProviderUnavailable()
    // A signed terminal observation never grants rights. Conflicting/partial payments remain Review.
    if (['CANCELLED','FAILED','EXPIRED'].includes(p.status) && p.amountPaid === 0 && p.transactions.length === 0)
      return { linkId: p.id, settled: false, reason: p.status.toLowerCase() }
    if (['PENDING','PROCESSING','UNDERPAID'].includes(p.status)) return { linkId: p.id, settled: false, reason: 'pending' }
    if (o.currencyEvidence !== 'signed_checkout') return { linkId: p.id, settled: false, reason: 'currency_unproven' }
    if (p.status !== 'PAID' || p.amountPaid !== 29000 || p.amountRemaining !== 0 || p.transactions.length !== 1
      || p.transactions[0].amount !== 29000 || !recipientMatches(p.transactions[0].accountNumber,p.transactions[0].virtualAccountNumber,this.recipient.accountNumber,binding)) {
      return { linkId: p.id, settled: false, reason: 'review' }
    }
    return { linkId: p.id, settled: true, reason: 'verified', proof: { channel: this.channel,
      orderCode: p.orderCode, amountVnd: 29000, currency: 'VND', currencyEvidence: 'signed_checkout',
      linkId: p.id, reference: p.transactions[0].reference } }
  }
}
