import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleMyProEntitlement } from '../../src/pro/server/handlers.ts'
import { extractBearerToken, rejectMethod, sendProJson } from '../../src/pro/server/http.ts'

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'GET') {
    rejectMethod(res, 'GET')
    return
  }

  try {
    const result = await handleMyProEntitlement({
      accessToken: extractBearerToken(req),
    })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/me]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi kiểm tra quyền PlayBoard Pro.' },
    })
  }
}
