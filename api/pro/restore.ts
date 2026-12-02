import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleRestoreOrder } from '../../src/pro/server/handlers.ts'
import {
  extractBearerToken,
  extractClientIp,
  parseJsonObject,
  readRequestBody,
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
    const body = parseJsonObject(await readRequestBody(req))
    const result = await handleRestoreOrder({
      orderCodeRaw: body.orderCode,
      clientIp: extractClientIp(req),
      accessToken: extractBearerToken(req),
    })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/restore]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi khôi phục mã đơn Pro.' },
    })
  }
}
