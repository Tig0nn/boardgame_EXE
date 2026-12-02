import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleCreateOrder } from '../../src/pro/server/handlers.ts'
import {
  extractBearerToken,
  extractClientIp,
  rejectMethod,
  sendProJson,
} from '../../src/pro/server/http.ts'

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    rejectMethod(res, 'POST')
    return
  }

  try {
    const result = await handleCreateOrder({
      clientIp: extractClientIp(req),
      accessToken: extractBearerToken(req),
    })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/create-order]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi tạo mã QR thanh toán.' },
    })
  }
}
