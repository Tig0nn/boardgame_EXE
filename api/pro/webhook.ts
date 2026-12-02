import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleBankWebhook } from '../../src/pro/server/handlers.ts'
import { readRequestBody, rejectMethod, sendProJson } from '../../src/pro/server/http.ts'

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    rejectMethod(res, 'POST')
    return
  }

  try {
    const rawBody = await readRequestBody(req)
    const result = await handleBankWebhook({
      headers: req.headers,
      rawBody,
    })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/webhook]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi xử lý webhook thanh toán.' },
    })
  }
}
