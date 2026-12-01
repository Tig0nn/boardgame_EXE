import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { FakeOutcome } from './contracts.ts'
import type { Checkout, PaymentBinding, PaymentObservation, PaymentProvider, ProviderOrder, Settlement } from './provider.ts'

export function localBillingConfig(env: NodeJS.ProcessEnv) {
  if (Object.keys(env).some(k => /^EXPO_PUBLIC_.*(?:PAYOS|PAYMENT).*(?:KEY|SECRET|TOKEN|CLIENT_ID)/i.test(k) && env[k])) throw Error('Payment credentials must never be public configuration')
  if (!env.EXE_BILLING_MODE || env.EXE_BILLING_MODE === 'disabled') return null
  const url = new URL(env.DATABASE_URL ?? 'invalid:')
  if (env.EXE_BILLING_MODE !== 'fake' || env.EXE_ENV !== 'local-billing-test' || env.RENDER
    || !['test', 'development'].includes(env.NODE_ENV ?? '') || !['postgres:', 'postgresql:'].includes(url.protocol)
    || !['127.0.0.1', 'localhost'].includes(url.hostname) || !/^\/exe_premium_[a-z0-9_]+$/.test(url.pathname)
    || url.search || url.hash) throw Error('Billing requires an isolated local fake database')
  return { databaseUrl: env.DATABASE_URL! }
}
const proofSchema = z.object({
  orderId: z.string().min(1).max(64), orderCode: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  amountVnd: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), currency: z.literal('VND'),
  outcome: z.enum(['success', 'failure', 'refund']), environment: z.literal('local_fake'), signature: z.string().regex(/^[a-f0-9]{64}$/),
}).strict()
export type FakeProof = z.infer<typeof proofSchema>
type UnsignedProof = Omit<FakeProof, 'signature'>
function signingText(p: UnsignedProof) {
  return JSON.stringify([p.orderId, p.orderCode, p.amountVnd, p.currency, p.outcome, p.environment])
}
/** No fetch, merchant SDK or bank API. Key exists only in this local process. */
export class FakePaymentProvider implements PaymentProvider {
  readonly channel = 'fake-local'
  private readonly key = randomBytes(32)
  private readonly observations = new Map<number, PaymentObservation>()
  async createCheckout(order: ProviderOrder): Promise<Checkout> {
    if (order.sku !== 'exe_premium_lifetime' || order.amountVnd !== 29000 || order.currency !== 'VND') throw Error('Invalid test product')
    const result: Checkout = { channel: this.channel, linkId: order.id, orderCode: order.orderCode, amountVnd: 29000,
      currency: 'VND', currencyEvidence: 'signed_checkout', checkoutUrl: 'https://fake-payment.invalid/' + encodeURIComponent(order.id) }
    if (!this.observations.has(order.orderCode)) this.observations.set(order.orderCode, { linkId: order.id, settled: false, reason: 'pending' })
    return result
  }
  async getPayment(binding: PaymentBinding): Promise<PaymentObservation> {
    return this.observations.get(binding.orderCode) ?? { linkId: binding.id, settled: false, reason: 'unknown' }
  }
  async verifyWebhook(input: unknown): Promise<Settlement> {
    const receipt = this.verify(input)
    if (receipt.outcome !== 'success' || receipt.amountVnd !== 29000) throw Error('No successful test settlement')
    const proof: Settlement = { channel: this.channel, linkId: receipt.orderId, orderCode: receipt.orderCode, amountVnd: 29000,
      currency: 'VND', currencyEvidence: 'signed_webhook', reference: receipt.orderId + ':success' }
    this.observations.set(proof.orderCode, { linkId: proof.linkId, settled: true, reason: 'fake_verified', proof })
    return proof
  }
  receipt(order: { id: string; orderCode: number; amountVnd: number }, outcome: FakeOutcome): FakeProof {
    const proof: UnsignedProof = { orderId: order.id, orderCode: order.orderCode, amountVnd: order.amountVnd,
      currency: 'VND', outcome, environment: 'local_fake' }
    return { ...proof, signature: createHmac('sha256', this.key).update(signingText(proof)).digest('hex') }
  }
  verify(input: unknown): FakeProof {
    const proof = proofSchema.parse(input)
    const expected = createHmac('sha256', this.key).update(signingText(proof)).digest()
    if (!timingSafeEqual(expected, Buffer.from(proof.signature, 'hex'))) throw Error('Invalid fake signature')
    return proof
  }
}
