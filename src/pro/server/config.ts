declare const process: { env?: Record<string, string | undefined> } | undefined

export const DEFAULT_PRO_PRICE_VND = 29_000
export const DEFAULT_PRO_DURATION_DAYS = 30
export const PENDING_ORDER_TTL_SECONDS = 24 * 60 * 60
export const PAID_ORDER_TTL_SECONDS = 400 * 24 * 60 * 60

export interface ProServerConfig {
  bankCode: string
  bankAccount: string
  bankAccountName: string
  priceVnd: number
  durationDays: number
  licenseSecret: string
  sepayWebhookApiKey: string
  cassoSecureToken: string
  upstashUrl: string
  upstashToken: string
  supabaseUrl: string
  supabaseServiceRoleKey: string
  isProduction: boolean
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function getProServerConfig(
  envOverride?: Record<string, string | undefined>,
): ProServerConfig {
  const env = envOverride ?? (typeof process !== 'undefined' ? process.env ?? {} : {})
  const nodeEnv = (env.NODE_ENV ?? '').toLowerCase()
  const vercelEnv = (env.VERCEL_ENV ?? '').toLowerCase()
  const isProduction = vercelEnv === 'production' || (vercelEnv === '' && nodeEnv === 'production')

  const rawSecret = (env.PRO_LICENSE_SECRET ?? '').trim()
  const licenseSecret =
    rawSecret.length > 0
      ? rawSecret
      : isProduction
        ? ''
        : 'dev-local-playboard-pro-secret'

  const rawSupabaseUrl = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '')

  return {
    bankCode: (env.PRO_BANK_CODE ?? '').trim(),
    bankAccount: (env.PRO_BANK_ACCOUNT ?? '').trim(),
    bankAccountName: (env.PRO_BANK_ACCOUNT_NAME ?? '').trim(),
    priceVnd: readPositiveInt(env.PRO_PRICE_VND, DEFAULT_PRO_PRICE_VND),
    durationDays: readPositiveInt(env.PRO_DURATION_DAYS, DEFAULT_PRO_DURATION_DAYS),
    licenseSecret,
    sepayWebhookApiKey: (env.SEPAY_WEBHOOK_API_KEY ?? '').trim(),
    cassoSecureToken: (env.CASSO_SECURE_TOKEN ?? '').trim(),
    upstashUrl: (env.UPSTASH_REDIS_REST_URL ?? '').trim().replace(/\/+$/, ''),
    upstashToken: (env.UPSTASH_REDIS_REST_TOKEN ?? '').trim(),
    supabaseUrl: rawSupabaseUrl,
    supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
    isProduction,
  }
}

export function isBankConfigured(config: Partial<ProServerConfig>): boolean {
  return (config.bankCode ?? '').length > 0 && (config.bankAccount ?? '').length > 0
}

export function isSupabaseServerConfigured(config: Partial<ProServerConfig>): boolean {
  return (config.supabaseUrl ?? '').length > 0 && (config.supabaseServiceRoleKey ?? '').length > 0
}

export function isPersistentStoreConfigured(config: Partial<ProServerConfig>): boolean {
  return (
    isSupabaseServerConfigured(config) ||
    ((config.upstashUrl ?? '').length > 0 && (config.upstashToken ?? '').length > 0)
  )
}
