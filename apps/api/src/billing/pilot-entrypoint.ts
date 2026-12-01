import { startPilotServer } from './pilot-runtime.ts'

// Not referenced by the existing Render/game start command. Disabled mode reads no payOS key.
void startPilotServer(process.env, () => ({
  clientId: process.env.PAYOS_CLIENT_ID ?? '', apiKey: process.env.PAYOS_API_KEY ?? '',
  checksumKey: process.env.PAYOS_CHECKSUM_KEY ?? '', accountNumber: process.env.EXE_PILOT_RECIPIENT_ACCOUNT ?? '',
  bin: process.env.EXE_PILOT_RECIPIENT_BIN ?? '',
})).then(app => {
  if (!app) return
  const stop = () => { void app.close() }
  process.once('SIGINT', stop); process.once('SIGTERM', stop)
}).catch(() => { console.error('Billing pilot startup refused; no upstream details logged'); process.exitCode = 1 })
