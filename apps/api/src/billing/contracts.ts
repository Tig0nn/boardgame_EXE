export const product = Object.freeze({
  sku: 'exe_premium_lifetime', amountVnd: 29000, currency: 'VND', catalogVersion: 1,
  purchaseType: 'one_time', duration: 'lifetime', environment: 'local_fake',
  featureCodes: ['advanced_analysis', 'result_export', 'game_history', 'result_comparison'],
})
export type FakeOutcome = 'success' | 'failure' | 'refund'
export type Order = { id: string; orderCode: number; amountVnd: number; sku: string; currency: string; status: string; environment: 'local_fake' }
export type Entitlement = { sku: string; status: 'active' | 'revoked'; featureCodes: string[]; environment: 'local_fake' }
