import assert from 'node:assert/strict'
import test from 'node:test'
import { readPilotConfig } from '../src/billing/pilot-config.ts'
import { pilotDbTarget, startPilotServer } from '../src/billing/pilot-runtime.ts'
import { PilotPayOSProvider } from '../src/billing/pilot-provider.ts'
import { checkout, payment, response, synthetic, webhook } from './payos-fixtures.ts'

const base = { EXE_PILOT_MODE: 'mock', NODE_ENV: 'test', EXE_ENV: 'local-billing-test', EXE_PILOT_PROJECT_REF: 'whafkpoyjevhicmsfwtr',
  EXE_PILOT_CHANNEL: 'pilot-fixture', EXE_PILOT_EPOCH: '202611290001',
  EXE_PILOT_RETURN_ORIGIN: 'https://billing.example.test' }

test('pilot defaults disabled and never reads payment credentials', () => {
  assert.equal(readPilotConfig({}), null)
  const env = { ...base }
  Object.defineProperty(env, 'PAYOS_API_KEY', { get() { throw Error('must not read') } })
  assert.equal(readPilotConfig(env)?.projectRef, 'whafkpoyjevhicmsfwtr')
})
test('429 respects seconds and HTTP-date Retry-After; transport never retries checkout',async()=>{
  const cfg=readPilotConfig(base)!,o={id:'test',orderCode:2026112900011,sku:'exe_premium_lifetime',amountVnd:29000,currency:'VND'}
  for(const hint of ['30',new Date(Date.now()+30000).toUTCString()]){
    let calls=0
    const p=PilotPayOSProvider.mock(cfg,synthetic,async()=>{calls++;return new Response('{}',{status:429,headers:{'retry-after':hint}})})
    await assert.rejects(()=>p.createCheckout(o),(e:unknown)=>!!e&&typeof e==='object'&&'retryAfterMs'in e&&Number(e.retryAfterMs)>=20000)
    assert.equal(calls,1)
  }
})
test('pilot rejects mixed project, unsafe origin and live without separate deployment authorization', () => {
  for (const patch of [{ EXE_PILOT_PROJECT_REF: 'yqikecqeijeaygmmjdyg' },
    { EXE_PILOT_RETURN_ORIGIN: 'http://localhost' }, { EXE_PILOT_EPOCH: '0' },
    { EXE_PILOT_MODE: 'payos_live' }, { EXE_PILOT_MODE: 'live' }]) {
    assert.throws(() => readPilotConfig({ ...base, ...patch }))
  }
})
test('purchase kill switch defaults off independently of recovery', () => {
  assert.equal(readPilotConfig(base)?.allowPurchases, false)
  assert.equal(readPilotConfig({ ...base, EXE_PILOT_PURCHASES: '1' })?.allowPurchases, true)
})

test('signed canceled, expired and failed checkout states are explicit and never settlement proof',async()=>{
  const cfg=readPilotConfig(base)!,order={id:'test',orderCode:2026112900011,sku:'exe_premium_lifetime',amountVnd:29000,currency:'VND'}
  for(const status of ['CANCELLED','FAILED','EXPIRED']){
    const provider=PilotPayOSProvider.mock(cfg,synthetic,async()=>response(payment(order.orderCode,{status,amountPaid:0,amountRemaining:29000,transactions:[]})))
    const observation=await provider.getPayment(order)
    assert.equal(observation.settled,false);assert.equal(observation.proof,undefined)
    assert.equal(observation.reason,status.toLowerCase())
  }
})
test('disabled bootstrap never invokes the secret loader; staging/admin DB rejected', async () => {
  assert.equal(await startPilotServer({}, () => { throw Error('no credential reads allowed') }), null)
  const cfg=readPilotConfig(base)!
  for (const target of ['postgresql://postgres:synthetic@db.whafkpoyjevhicmsfwtr.supabase.co/postgres',
    'postgresql://exe_billing_api_login:synthetic@db.yqikecqeijeaygmmjdyg.supabase.co/postgres']) assert.throws(()=>pilotDbTarget(target,cfg,'api'))
})
test('official SDK mock binds exact proof and never grants from pending, currency omission or mismatches', async () => {
  const cfg=readPilotConfig(base)!,order={id:'test',orderCode:2026112900011,sku:'exe_premium_lifetime',amountVnd:29000,currency:'VND'}
  let patch:Record<string,unknown>={}
  const provider=PilotPayOSProvider.mock(cfg,synthetic,async(_input,init)=>response(init?.method==='POST'?checkout(order.orderCode,patch):payment(order.orderCode,patch)))
  assert.equal((await provider.createCheckout(order)).currencyEvidence,'signed_checkout')
  assert.equal((await provider.getPayment(order)).settled,false)
  assert.equal((await provider.getPayment({...order,currencyEvidence:'signed_checkout'})).settled,true)
  for(const bad of [{amountPaid:30000},{amountPaid:10000,status:'UNDERPAID'},{status:'PENDING',amountPaid:0}]){patch=bad;assert.equal((await provider.getPayment({...order,currencyEvidence:'signed_checkout'})).settled,false)}
  patch={currency:'USD'};await assert.rejects(()=>provider.getPayment({...order,currencyEvidence:'signed_checkout'}))
  for(const bad of [{orderCode:1},{accountNumber:'other'},{checkoutUrl:'https://attacker.example/web/x'}]){patch=bad;await assert.rejects(()=>provider.createCheckout(order))}
  await assert.rejects(()=>provider.verifyWebhook({...webhook(order.orderCode),signature:'0'.repeat(64)}))
})
