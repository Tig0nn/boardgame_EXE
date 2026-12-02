import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleVerifyLicense } from '../../src/pro/server/handlers.ts'
import { extractBearerToken, parseJsonObject, readRequestBody, rejectMethod, sendProJson } from '../../src/pro/server/http.ts'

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
    const result = await handleVerifyLicense({ token: body.token, accessToken: extractBearerToken(req) })
    sendProJson(res, result)
  } catch (err) {
    console.error('[pro/verify]', err)
    sendProJson(res, {
      status: 500,
      body: { ok: false, error: 'Lỗi máy chủ khi xác thực gói Pro.' },
    })
  }
}
