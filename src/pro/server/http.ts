import type { ProApiResult } from './handlers.ts'

export interface ProIncomingMessage {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
  socket?: { remoteAddress?: string }
  on?(event: string, listener: (chunk: unknown) => void): unknown
}

export interface ProServerResponse {
  statusCode: number
  setHeader(name: string, value: string): unknown
  end(data?: string): unknown
}

export function extractBearerToken(req: ProIncomingMessage): string | null {
  for (const [key, value] of Object.entries(req.headers)) {
    if (key.toLowerCase() !== 'authorization' || value === undefined) continue
    const raw = Array.isArray(value) ? value[0] : value
    if (typeof raw !== 'string') continue
    const match = /^Bearer\s+(.+)$/i.exec(raw.trim())
    if (match && match[1]) return match[1].trim()
  }
  return null
}

export function extractClientIp(req: ProIncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]?.trim() || '127.0.0.1'
  }
  const realIp = req.headers['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim()
  }
  return req.socket?.remoteAddress || '127.0.0.1'
}

export async function readRequestBody(req: ProIncomingMessage): Promise<unknown> {
  if (req.body !== undefined) return req.body
  if (!req.on) return {}

  return new Promise((resolve, reject) => {
    const chunks: string[] = []
    let bytes = 0
    const maxBytes = 65_536

    req.on?.('data', chunk => {
      const piece = typeof chunk === 'string' ? chunk : String(chunk)
      bytes += piece.length
      if (bytes > maxBytes) {
        reject(new Error('Payload vượt quá giới hạn 64KB.'))
        return
      }
      chunks.push(piece)
    })

    req.on?.('end', () => resolve(chunks.join('')))
    req.on?.('error', err => reject(err))
  })
}

export function readQueryParam(url: string | undefined, key: string): string {
  if (!url) return ''
  try {
    return new URL(url, 'http://localhost').searchParams.get(key) ?? ''
  } catch {
    return ''
  }
}

export function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    if (!raw.trim()) return {}
    try {
      const parsed = JSON.parse(raw) as unknown
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
}

export function sendProJson(res: ProServerResponse, result: ProApiResult): void {
  res.statusCode = result.status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(result.body))
}

export function rejectMethod(res: ProServerResponse, allowedMethod: string): void {
  res.setHeader('Allow', allowedMethod)
  sendProJson(res, {
    status: 405,
    body: { ok: false, error: 'Method Not Allowed' },
  })
}
