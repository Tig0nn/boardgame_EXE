import test from 'node:test'
import assert from 'node:assert/strict'
import { PayOSPaymentProvider, billingMode } from '../src/billing/payos.ts'
import { checkout, payment, response, webhook } from './payos-fixtures.ts'
import { FakePaymentProvider } from '../src/billing/fake.ts'
import { createHmac } from 'node:crypto'

const order = { id: 'local-order', orderCode: 1, amountVnd: 29000, sku: 'exe_premium_lifetime', currency: 'VND' }
test('billing defaults disabled; live cannot activate in any environment or via public secrets', () => {
  assert.equal(billingMode({}), 'disabled')
  for (const NODE_ENV of ['test','development','production']) assert.throws(() => billingMode({ EXE_BILLING_MODE: 'payos_live', NODE_ENV }))
  assert.throws(() => billingMode({ EXPO_PUBLIC_PAYOS_CHECKSUM_KEY: 'do-not-log-me' }))
})
test('official SDK signs create and verifies signed checkout; no call on construction; no retries', async () => {
  let calls = 0
  const p = PayOSPaymentProvider.offline(async (url, init) => {
    calls++; assert.equal(new URL(String(url)).hostname, 'offline-payos.invalid')
    const body = JSON.parse(String(init?.body)); assert.equal(body.amount, 29000); assert.ok(body.signature)
    assert.equal(body.buyerEmail, undefined); return response(checkout())
  })
  assert.equal(calls,0); const c = await p.createCheckout(order)
  assert.equal(c.currencyEvidence,'signed_checkout'); assert.equal(c.channel,'offline-channel'); assert.equal(calls,1)
})
test('unsigned/unsafe/mismatched checkout never exposes a checkout URL', async () => {
  const patches = [{ amount: 1 }, { currency:'USD' }, { orderCode:2 }, { bin:'111111' }, { accountNumber:'OTHER' },
    { checkoutUrl:'http://pay.payos.vn/web/link-1' }, { checkoutUrl:'https://evil.example/web/link-1' },
    { checkoutUrl:'https://pay.payos.vn/web/other' }, { checkoutUrl:'https://pay.payos.vn@evil.example/web/link-1' }]
  for(const patch of patches) await assert.rejects(PayOSPaymentProvider.offline(async()=>response(checkout(1,patch))).createCheckout(order))
  await assert.rejects(PayOSPaymentProvider.offline(async()=>Response.json({code:'00',data:checkout()})).createCheckout(order))
})
test('await official webhook verification; ignore unsigned outer envelope', async () => {
  const p=PayOSPaymentProvider.offline(async()=>{throw Error('Webhook must not fetch')})
  const body=webhook(); const verified=await p.verifyWebhook({...body,success:false,code:'99'})
  assert.equal(verified.amountVnd,29000);assert.equal(verified.currencyEvidence,'signed_webhook')
  await assert.rejects(p.verifyWebhook({...body,signature:'0'.repeat(64)}))
  for(const patch of [{amount:1},{amount:30000},{currency:'USD'},{accountNumber:'OTHER'},{code:'99'},{paymentLinkId:''}]) await assert.rejects(p.verifyWebhook(webhook(1,patch)))
  await assert.rejects(p.verifyWebhook({success:true}))
})
test('signed get has no documented currency: it cannot alone prove settlement after unknown create', async () => {
  const p=PayOSPaymentProvider.offline(async()=>response(payment()))
  const noCurrency=await p.getPayment(order)
  assert.equal(noCurrency.settled,false); assert.equal(noCurrency.reason,'currency_unproven')
  const bound=await p.getPayment({...order,linkId:'link-1',currencyEvidence:'signed_checkout'})
  assert.equal(bound.settled,true)
  for(const patch of [{amountPaid:30000},{amountPaid:10000,amountRemaining:19000},{id:'wrong'}, {transactions:[]},{currency:'USD'}, {orderCode:2}]){
    const q=PayOSPaymentProvider.offline(async()=>response(payment(1,patch)))
    const result=await q.getPayment({...order,linkId:'link-1',currencyEvidence:'signed_checkout'}).catch(()=>null)
    assert.ok(!result?.settled)
  }
})
test('channel checksum mismatch, tampered response and redirect are rejected by actual SDK',async()=>{
  const p=PayOSPaymentProvider.offline(async()=>response(checkout()))
  const body=webhook();const canonical=Object.keys(body.data).sort().map(k=>k+'='+String(body.data[k as keyof typeof body.data])).join('&')
  await assert.rejects(p.verifyWebhook({...body,signature:createHmac('sha256','different-offline-channel').update(canonical).digest('hex')}))
  await assert.rejects(PayOSPaymentProvider.offline(async()=>{
    const signed=await response(checkout()),raw=await signed.json();raw.data.amount=1;return Response.json(raw)
  }).createCheckout(order))
  let requests=0
  await assert.rejects(PayOSPaymentProvider.offline(async()=>{requests++;return new Response(null,{status:302,headers:{location:'https://api-merchant.payos.vn'}})}).createCheckout(order))
  assert.equal(requests,1)
})
test('SDK logs and thrown errors do not expose upstream messages or synthetic credentials',async()=>{
  const logged:unknown[]=[];const original=console.debug;const env=process.env.PAYOS_LOG
  console.debug=(...v)=>{logged.push(v)};process.env.PAYOS_LOG='debug'
  try{
    const p=PayOSPaymentProvider.offline(async()=>{throw Error('sensitive-provider-body')})
    await assert.rejects(p.createCheckout(order),e=>e instanceof Error&&!e.message.includes('sensitive-provider-body'))
    assert.deepEqual(logged,[])
  }finally{console.debug=original;if(env===undefined)delete process.env.PAYOS_LOG;else process.env.PAYOS_LOG=env}
})
test('fake provider also satisfies checkout/get/verifyWebhook interface without changing legacy receipts',async()=>{
  const p=new FakePaymentProvider(),c=await p.createCheckout(order)
  assert.equal((await p.getPayment(order)).settled,false)
  const receipt=p.receipt(order,'success'),proof=await p.verifyWebhook(receipt)
  assert.equal(proof.linkId,c.linkId);assert.equal((await p.getPayment(order)).settled,true)
  assert.equal(p.verify(receipt).outcome,'success')
})
test('SDK timeout/rejection is bounded with zero automatic create retries and generic error', async () => {
  let calls=0
  const p=PayOSPaymentProvider.offline(async(_url,init)=>{
    calls++;return new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(Error('synthetic-sensitive-error')),{once:true}))
  },25)
  await assert.rejects(p.createCheckout(order),e=>e instanceof Error&&!e.message.includes('synthetic-sensitive-error'))
  assert.equal(calls,1)
})
