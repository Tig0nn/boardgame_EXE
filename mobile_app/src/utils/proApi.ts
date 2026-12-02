import type { ProLicenseRecord } from '../../../src/game/entitlements.ts'

export interface CreateProOrderResponse {
  ok: true
  orderCode: string
  planId: 'playboard-pro'
  amountVnd: number
  durationDays: number
  bankCode: string
  bankAccount: string
  bankAccountName: string
  transferContent: string
  qrUrl: string
  expiresAt: number
}

export type OrderStatusResponse =
  | {
      ok: true
      orderCode: string
      status: 'pending' | 'expired'
      amountVnd: number
      expiresAt?: number
    }
  | {
      ok: true
      orderCode: string
      status: 'underpaid'
      amountVnd: number
      paidAmountVnd: number
    }
  | {
      ok: true
      orderCode: string
      status: 'paid'
      amountVnd: number
      paidAt?: number
      license: ProLicenseRecord
    }

export interface RestoreProOrderResponse {
  ok: true
  orderCode: string
  tier: 'pro'
  license: ProLicenseRecord
}

export interface VerifyProLicenseResponse {
  ok: true
  valid: boolean
  tier: 'pro' | 'free'
  orderCode?: string
  expiresAt?: number
  reason?: string
}

export class ProApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new ProApiError('Không thể kết nối máy chủ thanh toán. Kiểm tra mạng và thử lại.', 0)
  }

  let data: Record<string, unknown> | null
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    data = null
  }

  if (!response.ok || !data || data.ok !== true) {
    const serverMsg =
      data && typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : response.status === 404
          ? 'API thanh toán chưa sẵn sàng trên môi trường chạy cục bộ (hãy dùng Vercel hoặc dev server).'
          : `Yêu cầu thất bại (${response.status}).`
    throw new ProApiError(serverMsg, response.status)
  }

  return data as unknown as T
}

export async function createProOrder(): Promise<CreateProOrderResponse> {
  return requestJson<CreateProOrderResponse>('/api/pro/create-order', { method: 'POST' })
}

export async function getProOrderStatus(orderCode: string): Promise<OrderStatusResponse> {
  const encoded = encodeURIComponent(orderCode.trim().toUpperCase())
  return requestJson<OrderStatusResponse>(`/api/pro/order-status?orderCode=${encoded}`, {
    method: 'GET',
  })
}

export async function restoreProOrder(orderCode: string): Promise<RestoreProOrderResponse> {
  return requestJson<RestoreProOrderResponse>('/api/pro/restore', {
    method: 'POST',
    body: JSON.stringify({ orderCode }),
  })
}

export async function verifyProLicenseApi(token: string): Promise<VerifyProLicenseResponse> {
  return requestJson<VerifyProLicenseResponse>('/api/pro/verify', {
    method: 'POST',
    body: JSON.stringify({ token }),
  })
}
