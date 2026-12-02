import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleOrderStatus } from '../../src/pro/server/handlers.ts'
import { extractBearerToken, readQueryParam, rejectMethod, sendProJson } from '../../src/pro/server/http.ts'

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'GET') {
    rejectMethod(res, 'GET')
    return
  }

  try {
    const orderCode = readQueryParam(req.url, 'orderCode')
    const result = await handleOrderStatus({ orderCodeRaw: orderCode, accessToken: extractBearerToken(req) })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/order-status]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi kiểm tra trạng thái đơn.' },
    })
  }
}
