import { randomUUID } from 'node:crypto'
import Fastify, { LogController } from 'fastify'
import type {FastifyServerOptions} from 'fastify'
import { z } from 'zod'
import { createAuthenticator, type JwtAuthConfig } from '../auth.ts'
import { ApiError, sendError } from '../errors.ts'
import type { PilotConfig } from './pilot-config.ts'
import { pilotProduct } from './pilot-config.ts'

declare module 'fastify' {
  interface FastifyRequest { billingOwner: string }
}
import type { PilotBilling } from './pilot-service.ts'
import {PilotWebhookRejection} from './pilot-webhook-diagnostics.ts'

/** Billing-only application; never registers gameplay, fake completion or admin grant endpoints. */
export function buildPilotApp(service: PilotBilling, cfg: PilotConfig, mockAuth?: JwtAuthConfig, logger:FastifyServerOptions['logger'] = false) {
  if (mockAuth && cfg.mode !== 'mock') throw Error('Auth override is test-only')
  const auth = mockAuth ?? { issuer: cfg.issuer, audience: 'authenticated', jwksUrl: new URL(cfg.issuer + '/.well-known/jwks.json') }
  const app = Fastify({ logger, logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false, genReqId: () => randomUUID(), bodyLimit: 8192, requestTimeout: 10000, connectionTimeout: 15000 })
  app.setErrorHandler((e, req, reply) => {
    if(e instanceof PilotWebhookRejection&&req.routeOptions.url==='/v1/billing/webhooks/payos')req.log.warn({event:'billing_webhook_rejected',...e.diagnostic})
    return sendError(e,reply)
  })
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({ 'Cache-Control': 'no-store', 'X-Request-Id': req.id, 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Strict-Transport-Security': 'max-age=31536000' })
  })
  app.addHook('onResponse', async (req, reply) => { req.log.info({ event: 'billing_response', requestId: req.id,
    route: req.routeOptions.url ?? 'unmatched', statusCode: reply.statusCode, durationMs: reply.elapsedTime }) })
  app.get('/health', async () => ({ status: 'ok' }))
  app.get('/ready', async () => service.ready())
  for (const path of ['/billing/return','/billing/cancel']) app.get(path, async (_req, reply) => reply.type('text/html').send(
    '<!doctype html><html lang="vi"><meta charset="utf-8"><title>EXE Premium</title><body><p>Quay lại EXE để kiểm tra trạng thái đơn. Trang này không xác nhận thanh toán.</p><a href="/billing/">Kiểm tra Premium trên Web</a><p><a href="exe-boardgame://billing/return">Mở EXE Android</a></p></body></html>'))
  let active = 0, start = Date.now(), requests = 0
  app.post('/v1/billing/webhooks/payos', async req => {
    if (Date.now() - start >= 60000) { start = Date.now(); requests = 0 }
    if (++requests > 60 || active >= 4) throw new ApiError(429, 'BILLING_RATE_LIMITED', 'Retry later')
    active++
    try { return await service.webhook(req.body) } finally { active-- }
  })
  app.register(async api => {
    api.decorateRequest('billingOwner', '')
    const authenticate = createAuthenticator(auth)
    api.addHook('onRequest', async req => { req.billingOwner = await authenticate(req.headers.authorization) })
    const id = (raw: unknown) => z.object({ id: z.uuid() }).strict().parse(raw).id
    api.get('/products', async req => service.products(req.billingOwner))
    api.get('/entitlements/me', async req => service.entitlements(req.billingOwner))
    api.get('/orders', async req => {
      const query = z.object({ cursor: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(10).optional() }).strict().parse(req.query)
      return service.orders(req.billingOwner, query.cursor, query.limit)
    })
    api.get('/orders/:id', async req => service.order(req.billingOwner, id(req.params)))
    api.post('/orders', { bodyLimit: 1024 }, async req => {
      z.object({ sku: z.literal(pilotProduct.sku), catalogVersion: z.literal(1) }).strict().parse(req.body)
      return service.create(req.billingOwner, z.uuid().parse(req.headers['idempotency-key']))
    })
    api.post('/orders/:id/reconcile', async (req, reply) => {
      if (req.body != null) z.object({}).strict().parse(req.body)
      const result = await service.reconcile(req.billingOwner, id(req.params))
      return reply.code(result.order.status === 'paid' ? 200 : 202).send(result)
    })
    api.post('/authorize', async req => {
      const input = z.object({ feature: z.string().max(40) }).strict().parse(req.body)
      return service.authorize(req.billingOwner, input.feature)
    })
  }, { prefix: '/v1/billing' })
  return app
}
