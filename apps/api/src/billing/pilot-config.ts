import { z } from 'zod'

export const pilotProduct = Object.freeze({ sku: 'exe_premium_lifetime', amountVnd: 29000,
  currency: 'VND', catalogVersion: 1, purchaseType: 'one_time', duration: 'lifetime',
  featureCodes: ['advanced_analysis', 'result_export', 'game_history', 'result_comparison'] })
export const billingProject = 'whafkpoyjevhicmsfwtr'
export type PilotConfig = { mode: 'mock' | 'live'; projectRef: string; issuer: string;
  channel: string; epoch: number; returnOrigin: string; allowPurchases: boolean; checkoutPolicy?: 'backup_checkpoint'|'independent_internal' }

/** No credential reads. Live startup additionally requires explicit deployment authorization. */
export function readPilotConfig(env: NodeJS.ProcessEnv): PilotConfig | null {
  const mode = env.EXE_PILOT_MODE ?? 'disabled'
  if (mode === 'disabled') return null
  if (mode !== 'mock' && mode !== 'live') throw Error('Invalid pilot mode')
  if (env.EXE_BILLING_MODE && env.EXE_BILLING_MODE !== 'disabled') throw Error('Fake and pilot profiles cannot be mixed')
  if (Object.keys(env).some(k => /^EXPO_PUBLIC_.*PAYOS.*(?:KEY|SECRET|TOKEN|CLIENT_ID)/i.test(k))) throw Error('Payment credentials must never be public')
  if (mode === 'mock' && (env.NODE_ENV !== 'test' || env.EXE_ENV !== 'local-billing-test')) throw Error('Mock pilot is test-only')
  if (mode === 'live' && env.EXE_PILOT_DEPLOY_APPROVAL !== 'owner-approved-pilot-deployment') throw Error('Live deployment not authorized')
  const checkoutPolicy = env.EXE_PILOT_CHECKOUT_POLICY ?? 'backup_checkpoint'
  if (!['backup_checkpoint','independent_internal'].includes(checkoutPolicy)
    || checkoutPolicy === 'independent_internal' && env.EXE_PILOT_INDEPENDENT_APPROVAL !== 'owner-approved-two-buyer-independent-pilot') throw Error('Independent pilot not approved')
  if (env.EXE_PILOT_PROJECT_REF !== billingProject) throw Error('Dedicated billing project required')
  const channel = z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/).parse(env.EXE_PILOT_CHANNEL)
  const epoch = z.coerce.number().int().positive().max(Math.floor((Number.MAX_SAFE_INTEGER - 2) / 10)).parse(env.EXE_PILOT_EPOCH)
  const u = new URL(env.EXE_PILOT_RETURN_ORIGIN ?? '')
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash
    || u.hostname === 'localhost' || !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname)) throw Error('HTTPS return origin required')
  return { mode, projectRef: billingProject, issuer: `https://${billingProject}.supabase.co/auth/v1`,
    channel, epoch, returnOrigin: u.origin, allowPurchases: env.EXE_PILOT_PURCHASES === '1', checkoutPolicy: checkoutPolicy as PilotConfig['checkoutPolicy'] }
}
