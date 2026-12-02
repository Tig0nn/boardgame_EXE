import { readFileSync } from 'node:fs'
import { Pool, type ClientBase } from 'pg'
import { readPilotConfig, type PilotConfig } from './pilot-config.ts'
import { PilotPayOSProvider, type PilotCredentials } from './pilot-provider.ts'
import { PilotBilling } from './pilot-service.ts'
import { buildPilotApp } from './pilot-app.ts'
import {registerPilotWeb} from './pilot-web.ts'
import {resolve} from 'node:path'
import {loadRecipientBindings} from './pilot-recipient.ts'

export async function initializePilotConnection(client: ClientBase, role: 'api' | 'fulfillment') {
  await client.query(role === 'api' ? 'SET ROLE exe_billing_api' : 'SET ROLE exe_billing_fulfillment')
  await client.query("SET statement_timeout='5s'")
}

/** Dedicated session-pooler/direct connection; never accepts gameplay runtime credentials. */
export function pilotDbTarget(raw: string | undefined, cfg: PilotConfig, role: 'api' | 'fulfillment') {
  const u = new URL(raw ?? '')
  const expected = `exe_billing_${role}_login`
  const direct = u.hostname === `db.${cfg.projectRef}.supabase.co`
  const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname)
  if (!['postgres:','postgresql:'].includes(u.protocol) || !u.password || u.pathname !== '/postgres' || u.search || u.hash
    || (u.port && u.port !== '5432') || (!direct && !pooler)
    || decodeURIComponent(u.username) !== (direct ? expected : expected + '.' + cfg.projectRef)) throw Error('Invalid dedicated billing database role/target')
  return u.href
}

/** No top-level start, key lookup or IO. Future explicit live bootstrap after separate approval. */
export async function startPilotServer(env: NodeJS.ProcessEnv, loadCredentials: () => PilotCredentials) {
  const cfg = readPilotConfig(env)
  if (!cfg) return null
  if (cfg.mode !== 'live') throw Error('Mock startup requires the isolated test harness')
  const apiUrl = pilotDbTarget(env.EXE_PILOT_API_DATABASE_URL, cfg, 'api')
  const writerUrl = pilotDbTarget(env.EXE_PILOT_FULFILLMENT_DATABASE_URL, cfg, 'fulfillment')
  const ca = readFileSync(env.EXE_PILOT_DB_CA_FILE ?? '', 'utf8')
  const credentials=loadCredentials()
  const provider = PilotPayOSProvider.live(cfg, credentials,loadRecipientBindings(env,cfg,credentials))
  const options = { max: 2, ssl: { ca, rejectUnauthorized: true }, statement_timeout: false as const,
    connectionTimeoutMillis: 4000, idleTimeoutMillis: 10000 }
  // Session poolers need explicit initialization instead of assuming startup parameters forward.
  const api = new Pool({ ...options, connectionString: apiUrl, onConnect: client => initializePilotConnection(client,'api') })
  const writer = new Pool({ ...options, connectionString: writerUrl, onConnect: client => initializePilotConnection(client,'fulfillment') })
  const service = new PilotBilling(api, writer, cfg, provider)
  const app = buildPilotApp(service, cfg, undefined, true)
  for (const pool of [api,writer]) pool.on('error', () => { app.log.warn({event:'billing_pool_error'}) })
  app.addHook('onClose', async () => { await api.end(); await writer.end() })
  try {
    if(env.EXE_PILOT_WEB_ENABLED==='1')await registerPilotWeb(app,cfg,resolve('apps/billing-web/dist'))
    await service.ready()
    const port = Number(env.PORT ?? 3119)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid pilot PORT')
    await app.listen({ host: '0.0.0.0', port })
    return app
  } catch { await app.close(); throw Error('Pilot startup refused; check approved configuration') }
}
