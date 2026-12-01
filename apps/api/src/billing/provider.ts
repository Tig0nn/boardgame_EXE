export type ProviderOrder = { id: string; orderCode: number; sku: string; amountVnd: number; currency: string }
export type PaymentBinding = ProviderOrder & { linkId?: string; currencyEvidence?: 'signed_checkout' }
export type Checkout = { channel: string; linkId: string; orderCode: number; amountVnd: number; currency: 'VND';
  currencyEvidence: 'signed_checkout'; checkoutUrl: string }
export type Settlement = { channel: string; linkId: string; orderCode: number; amountVnd: number; currency: 'VND';
  currencyEvidence: 'signed_webhook' | 'signed_checkout'; reference: string }
export type PaymentObservation = { linkId: string; settled: boolean; reason: string; proof?: Settlement }
/** Server-side interface only. No client/redirect is a source of settlement proof. */
export interface PaymentProvider {
  readonly channel: string
  createCheckout(order: ProviderOrder): Promise<Checkout>
  getPayment(binding: PaymentBinding): Promise<PaymentObservation>
  verifyWebhook(body: unknown): Promise<Settlement>
}
