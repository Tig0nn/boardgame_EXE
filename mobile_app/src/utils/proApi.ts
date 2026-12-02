import type { ProLicenseRecord } from '../../../src/game/entitlements.ts'
import { getCurrentAccessToken } from '../auth/supabaseClient'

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

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getCurrentAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function createProOrder(): Promise<CreateProOrderResponse> {
  return requestJson<CreateProOrderResponse>('/api/pro/create-order', {
    method: 'POST',
    headers: await authHeaders(),
  })
}

export async function getProOrderStatus(orderCode: string): Promise<OrderStatusResponse> {
  const encoded = encodeURIComponent(orderCode.trim().toUpperCase())
  return requestJson<OrderStatusResponse>(`/api/pro/order-status?orderCode=${encoded}`, {
    method: 'GET',
    headers: await authHeaders(),
  })
}

export async function restoreProOrder(orderCode: string): Promise<RestoreProOrderResponse> {
  return requestJson<RestoreProOrderResponse>('/api/pro/restore', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ orderCode }),
  })
}

export async function fetchMyProEntitlement(): Promise<{
  ok: true
  tier: 'pro' | 'free'
  license: ProLicenseRecord | null
} | null> {
  const token = await getCurrentAccessToken()
  if (!token) return null
  return requestJson<{ ok: true; tier: 'pro' | 'free'; license: ProLicenseRecord | null }>(
    '/api/pro/me',
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
  )
}

export async function verifyProLicenseApi(token: string): Promise<VerifyProLicenseResponse> {
  return requestJson<VerifyProLicenseResponse>('/api/pro/verify', {
    method: 'POST',
    body: JSON.stringify({ token }),
    headers: await authHeaders(),
  })
}

export interface WhatIfQuota { premium:boolean;remaining:number|null;day:string }
export async function getWhatIfQuota():Promise<WhatIfQuota>{
 const res=await requestJson<{ok:true;quota:WhatIfQuota}>('/api/pro/what-if',{headers:await authHeaders()});return res.quota
}
export async function previewWhatIf(requestId:string,log:string,optionId:string){
 return requestJson<{ok:true;quota:WhatIfQuota;preview:{cashDelta:number;debtDelta:number;obligationsDelta:number;pendingFunding:number}}>('/api/pro/what-if',{method:'POST',headers:await authHeaders(),body:JSON.stringify({requestId,log,optionId})})
}
