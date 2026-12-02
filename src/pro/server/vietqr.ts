export const ORDER_CODE_PREFIX = 'PBPRO'
const ORDER_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const EXACT_ORDER_CODE_REGEX = /^PBPRO[A-Z0-9]{6}$/
const EMBEDDED_ORDER_CODE_REGEX = /\bPBPRO[A-Z0-9]{6}\b/i

export function generateOrderCode(
  randomBytesFn: (length: number) => Uint8Array = length =>
    globalThis.crypto.getRandomValues(new Uint8Array(length)),
): string {
  const bytes = randomBytesFn(6)
  let suffix = ''
  for (let i = 0; i < 6; i += 1) {
    const idx = bytes[i % bytes.length] % ORDER_CODE_ALPHABET.length
    suffix += ORDER_CODE_ALPHABET[idx]
  }
  return `${ORDER_CODE_PREFIX}${suffix}`
}

export function normalizeOrderCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  return EXACT_ORDER_CODE_REGEX.test(normalized) ? normalized : null
}

export function extractOrderCodeFromTransfer(description: unknown): string | null {
  if (typeof description !== 'string') return null
  const direct = EMBEDDED_ORDER_CODE_REGEX.exec(description)
  if (direct) return direct[0].toUpperCase()
  const compact = description.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const fallback = /PBPRO[A-Z0-9]{6}/.exec(compact)
  return fallback ? fallback[0] : null
}

export interface VietQrParams {
  bankCode: string
  bankAccount: string
  bankAccountName?: string
  amountVnd: number
  orderCode: string
}

export function buildVietQrUrl(params: VietQrParams): string {
  const query = new URLSearchParams({
    acc: params.bankAccount,
    bank: params.bankCode,
    amount: String(Math.max(1000, Math.round(params.amountVnd))),
    des: params.orderCode,
    template: 'compact',
  })
  return `https://qr.sepay.vn/img?${query.toString()}`
}
