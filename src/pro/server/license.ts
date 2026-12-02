import { normalizeOrderCode } from './vietqr.ts'

export interface ProLicensePayload {
  v: 1
  orderCode: string
  tier: 'pro'
  planId: 'playboard-pro'
  issuedAt: number
  expiresAt: number
}

export interface IssuedProLicense {
  token: string
  orderCode: string
  tier: 'pro'
  planId: 'playboard-pro'
  issuedAt: number
  expiresAt: number
}

export type VerifyProLicenseResult =
  | { valid: true; payload: ProLicensePayload }
  | { valid: false; reason: 'missing' | 'malformed' | 'invalid-signature' | 'expired' }

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(encoded: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4)
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  } catch {
    return null
  }
}

async function importHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  )
}

export async function signProLicense(
  params: { orderCode: string; issuedAt?: number; expiresAt: number },
  secret: string,
): Promise<IssuedProLicense> {
  const orderCode = normalizeOrderCode(params.orderCode)
  if (!orderCode) throw new Error('Mã đơn Pro không hợp lệ.')
  if (!secret) throw new Error('Thiếu PRO_LICENSE_SECRET.')

  const issuedAt = typeof params.issuedAt === 'number' ? params.issuedAt : Date.now()
  const payload: ProLicensePayload = {
    v: 1,
    orderCode,
    tier: 'pro',
    planId: 'playboard-pro',
    issuedAt,
    expiresAt: params.expiresAt,
  }

  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const key = await importHmacKey(secret, 'sign')
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    toArrayBuffer(encoder.encode(encodedPayload)),
  )
  const signature = toBase64Url(new Uint8Array(signatureBuffer))
  return {
    ...payload,
    token: `${encodedPayload}.${signature}`,
  }
}

export async function verifyProLicense(
  token: unknown,
  secret: string,
  now = Date.now(),
): Promise<VerifyProLicenseResult> {
  if (typeof token !== 'string' || token.trim().length === 0) {
    return { valid: false, reason: 'missing' }
  }
  if (!secret) {
    return { valid: false, reason: 'invalid-signature' }
  }

  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0 || dotIdx === token.length - 1 || token.indexOf('.', dotIdx + 1) !== -1) {
    return { valid: false, reason: 'malformed' }
  }

  const encodedPayload = token.slice(0, dotIdx)
  const encodedSignature = token.slice(dotIdx + 1)
  const payloadBytes = fromBase64Url(encodedPayload)
  const signatureBytes = fromBase64Url(encodedSignature)
  if (!payloadBytes || !signatureBytes) {
    return { valid: false, reason: 'malformed' }
  }

  const key = await importHmacKey(secret, 'verify')
  const signatureOk = await globalThis.crypto.subtle.verify(
    'HMAC',
    key,
    toArrayBuffer(signatureBytes),
    toArrayBuffer(encoder.encode(encodedPayload)),
  )
  if (!signatureOk) {
    return { valid: false, reason: 'invalid-signature' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(payloadBytes))
  } catch {
    return { valid: false, reason: 'malformed' }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, reason: 'malformed' }
  }
  const candidate = parsed as Partial<ProLicensePayload>
  const normalizedOrder = normalizeOrderCode(candidate.orderCode)
  if (
    candidate.v !== 1 ||
    !normalizedOrder ||
    candidate.tier !== 'pro' ||
    candidate.planId !== 'playboard-pro' ||
    typeof candidate.issuedAt !== 'number' ||
    typeof candidate.expiresAt !== 'number' ||
    !Number.isFinite(candidate.expiresAt)
  ) {
    return { valid: false, reason: 'malformed' }
  }

  if (candidate.expiresAt <= now) {
    return { valid: false, reason: 'expired' }
  }

  return {
    valid: true,
    payload: {
      v: 1,
      orderCode: normalizedOrder,
      tier: 'pro',
      planId: 'playboard-pro',
      issuedAt: candidate.issuedAt,
      expiresAt: candidate.expiresAt,
    },
  }
}
