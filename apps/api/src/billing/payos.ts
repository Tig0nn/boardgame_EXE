import { PayOS } from '@payos/node'
import { z } from 'zod'
import { localBillingConfig } from './fake.ts'
import { product } from './contracts.ts'
import type { Checkout, PaymentBinding, PaymentObservation, PaymentProvider, ProviderOrder, Settlement } from './provider.ts'

export function billingMode(env: NodeJS.ProcessEnv): 'disabled' | 'fake' {
  if (Object.keys(env).some(k => /^EXPO_PUBLIC_.*(?:PAYOS|PAYMENT).*(?:KEY|SECRET|TOKEN|CLIENT_ID)/i.test(k) && env[k])) {
    throw Error('Payment credentials must never be public configuration')
  }
  if (env.EXE_BILLING_MODE === 'payos_live') throw Error('payos_live is permanently blocked in Phase 3A')
  return localBillingConfig(env) ? 'fake' : 'disabled'
}

// Fixed synthetic channel, not a configurable merchant. No live factory or env-key reads.
const identity = Object.freeze({ clientId: 'offline-client', apiKey: 'offline-api',
  checksumKey: 'offline-checksum-not-a-merchant-secret', accountNumber: 'OFFLINE-ACCOUNT', bin: '000000' })
const code = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const link = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
const text = z.string().min(1).max(128)
const checkoutSchema = z.object({ orderCode: code, amount: z.literal(29000), currency: z.literal('VND'),
  paymentLinkId: link, accountNumber: z.literal(identity.accountNumber), bin: z.literal(identity.bin),
  status: z.literal('PENDING'), checkoutUrl: z.string().max(512) })
const webhookSchema = z.object({ orderCode: code, amount: z.literal(29000), currency: z.literal('VND'),
  paymentLinkId: link, accountNumber: z.literal(identity.accountNumber), reference: text, code: z.literal('00') })
const paymentSchema = z.object({ id: link, orderCode: code, amount: z.literal(29000),
  amountPaid: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  amountRemaining: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  status: z.enum(['PENDING','CANCELLED','UNDERPAID','PAID','EXPIRED','PROCESSING','FAILED']),
  transactions: z.array(z.object({ reference: text, amount: z.number().int().nonnegative(),
    accountNumber: z.literal(identity.accountNumber) })).max(100) })
const envelope = z.object({ code: z.string().max(16), desc: z.string().max(512), success: z.boolean(),
  data: z.record(z.string(), z.unknown()), signature: z.string().regex(/^[a-fA-F0-9]{64}$/) })
const failure = () => Error('Offline payOS proof unavailable or invalid; reconciliation required')

export class PayOSPaymentProvider implements PaymentProvider {
  readonly channel = 'offline-channel'
  private readonly sdk: PayOS
  private readonly timeout: number
  private constructor(sdk: PayOS, timeout: number) { this.sdk = sdk; this.timeout = timeout }
  /** Only a mandatory mock transport and reserved .invalid origin are supported in Phase 3A. */
  static offline(mockTransport: typeof fetch, timeout = 1500) {
    if (typeof mockTransport !== 'function' || !Number.isInteger(timeout) || timeout < 10 || timeout > 5000) throw failure()
    const sdk = new PayOS({ clientId: identity.clientId, apiKey: identity.apiKey, checksumKey: identity.checksumKey,
      partnerCode: 'offline-only', baseURL: 'https://offline-payos.invalid', timeout, maxRetries: 0, logLevel: 'off',
      fetchOptions: { redirect: 'error' }, fetch: async (input, init) => {
        const url = new URL(String(input))
        if (url.origin !== 'https://offline-payos.invalid' || !/^\/v2\/payment-requests(?:\/[A-Za-z0-9_-]+)?$/.test(url.pathname)) throw failure()
        return mockTransport(input, init)
      } })
    return new PayOSPaymentProvider(sdk, timeout)
  }
  private order(order: ProviderOrder) {
    if (order.sku !== product.sku || order.amountVnd !== 29000 || order.currency !== 'VND') throw failure()
    code.parse(order.orderCode)
  }
  private async bounded<T>(work: (signal: AbortSignal) => Promise<T>) {
    const cancel = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([work(cancel.signal), new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { cancel.abort(); reject(failure()) }, this.timeout)
      })])
    } catch { throw failure() } finally { if (timer) clearTimeout(timer) }
  }
  async createCheckout(order: ProviderOrder): Promise<Checkout> {
    this.order(order)
    try {
      // SDK 2.0.6 verifies signed response bodies. Disable POST retries: a timeout is ambiguous.
      // https://github.com/payOSHQ/payos-lib-node / resources/v2/payment-requests
      const raw = await this.bounded(signal => this.sdk.paymentRequests.create({ orderCode: order.orderCode,
        amount: 29000, description: 'EXE TEST', returnUrl: 'https://exe-offline.invalid/return',
        cancelUrl: 'https://exe-offline.invalid/cancel' }, { signal, timeout: this.timeout, maxRetries: 0 }))
      const data = checkoutSchema.parse(raw)
      const url = new URL(data.checkoutUrl)
      if (data.orderCode !== order.orderCode || url.origin !== 'https://pay.payos.vn' || url.username || url.password
        || url.pathname !== '/web/' + data.paymentLinkId || url.search || url.hash) throw failure()
      return { channel: this.channel, linkId: data.paymentLinkId, orderCode: data.orderCode, amountVnd: 29000,
        currency: 'VND', currencyEvidence: 'signed_checkout', checkoutUrl: url.href }
    } catch { throw failure() }
  }
  async verifyWebhook(body: unknown): Promise<Settlement> {
    try {
      const parsed = envelope.parse(body)
      // Await the official verifier, then use ONLY its signed data. Outer success/code are unsigned.
      const verified = await this.bounded(() => this.sdk.webhooks.verify(parsed as Parameters<PayOS['webhooks']['verify']>[0]))
      const data = webhookSchema.parse(verified)
      return { channel: this.channel, linkId: data.paymentLinkId, orderCode: data.orderCode, amountVnd: data.amount,
        currency: data.currency, currencyEvidence: 'signed_webhook', reference: data.reference }
    } catch { throw failure() }
  }
  async getPayment(binding: PaymentBinding): Promise<PaymentObservation> {
    this.order(binding)
    try {
      const raw = await this.bounded(signal => {
        const opts = { signal, timeout: this.timeout, maxRetries: 0 }
        return binding.linkId ? this.sdk.paymentRequests.get(binding.linkId, opts) : this.sdk.paymentRequests.get(binding.orderCode, opts)
      })
      // Currency is not part of documented GET, but an explicit contradictory value must fail.
      if ('currency' in raw && raw.currency !== 'VND') throw failure()
      const data = paymentSchema.parse(raw)
      if (data.orderCode !== binding.orderCode || (binding.linkId && data.id !== binding.linkId)) throw failure()
      // GET has no documented currency. A prior verified checkout must supply that evidence.
      if (binding.currencyEvidence !== 'signed_checkout') return { linkId: data.id, settled: false, reason: 'currency_unproven' }
      if (data.status !== 'PAID' || data.amountPaid !== 29000 || data.amountRemaining !== 0 || data.transactions.length !== 1
        || data.transactions[0].amount !== 29000) return { linkId: data.id, settled: false, reason: 'pending_or_manual_review' }
      return { linkId: data.id, settled: true, reason: 'verified_exact_settlement', proof: {
        channel: this.channel, orderCode: data.orderCode, amountVnd: 29000, currency: 'VND', currencyEvidence: 'signed_checkout',
        linkId: data.id, reference: data.transactions[0].reference } }
    } catch { throw failure() }
  }
}
