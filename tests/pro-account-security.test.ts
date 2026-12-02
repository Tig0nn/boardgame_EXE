import test from 'node:test'
import assert from 'node:assert/strict'
import { getProServerConfig } from '../src/pro/server/config.ts'
import { handleCreateOrder, handleBankWebhook, handleRestoreOrder, handleOrderStatus, handleVerifyLicense } from '../src/pro/server/handlers.ts'
import { MemoryProOrderStore } from '../src/pro/server/redis.ts'

const now = 1_800_000_000_000
const config = getProServerConfig({ PRO_PURCHASES_ENABLED: '1', PRO_BANK_CODE: 'MBBank', PRO_BANK_ACCOUNT: '123456', SEPAY_WEBHOOK_API_KEY: 'synthetic-key', PRO_LICENSE_SECRET: 'synthetic-only-secret' })
const authenticate = async (token?: string | null) => token === 'A' ? 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa' : token === 'B' ? 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb' : null
test('checkout defaults OFF; guest and client userId cannot create account-owned orders', async () => {
 const store = new MemoryProOrderStore(() => now)
 assert.equal((await handleCreateOrder({store, config: {...config,purchasesEnabled:false}, authenticate, accessToken:'A',now})).status,503)
 assert.equal((await handleCreateOrder({store,config,authenticate,now,userId:'forged'})).status,401)
 assert.equal(getProServerConfig({PRO_PRICE_VND:'2000',PRO_DURATION_DAYS:'999'}).priceVnd,29000)
 assert.equal(getProServerConfig({}).purchasesEnabled,false)
})
test('SePay concurrent duplicate settlement is atomic; order code or copied license cannot grant B', async () => {
 const store = new MemoryProOrderStore(() => now)
 const created = await handleCreateOrder({store,config,authenticate,accessToken:'A',now})
 assert.equal(created.status,200)
 const code = String(created.body.orderCode)
 const callback = {store,config,now,headers:{authorization:'Apikey synthetic-key'},rawBody:{id:42,accountNumber:'123456',gateway:'MBBank',transferType:'in',transferAmount:29000,content:code}}
 const results = await Promise.all(Array.from({length:8},()=>handleBankWebhook(callback)))
 assert.equal(results.flatMap(r=>r.body.activated as unknown[]).length,1)
 assert.equal(results.every(r=>r.body.success === true),true)
 for (const accessToken of ['B',null]) {
  const ctx={store,config,authenticate,accessToken,now,orderCodeRaw:code}
  assert.equal((await handleOrderStatus(ctx)).status, accessToken ? 404:401)
  assert.equal((await handleRestoreOrder(ctx)).status, accessToken ? 404:401)
 }
 const own=await handleRestoreOrder({store,config,authenticate,accessToken:'A',now,orderCodeRaw:code})
 const license=own.body.license as {token:string;expiresAt:number}
 assert.equal(license.expiresAt-now,720*3600_000)
 assert.equal((await handleVerifyLicense({store,config,authenticate,accessToken:'B',now,token:license.token})).body.valid,false)
 assert.equal(await store.getUserEntitlement((await authenticate('B'))!),null)
})
test('wrong beneficiary, missing stable tx ID, foreign provider code and wrong amount cannot grant Premium', async () => {
 const store=new MemoryProOrderStore(()=>now)
 const created=await handleCreateOrder({store,config,authenticate,accessToken:'A',now})
 const base={id:7,accountNumber:'123456',gateway:'MBBank',transferType:'in',transferAmount:29000,content:created.body.orderCode}
 for(const change of [{accountNumber:'wrong'},{id:undefined},{content:'202612020107431'},{transferAmount:29001}]){
  await handleBankWebhook({store,config,now,headers:{authorization:'Apikey synthetic-key'},rawBody:{...base,...change}})
 }
 assert.equal((await store.getOrder(String(created.body.orderCode)))?.status,'pending')
 assert.equal(await store.getUserEntitlement((await authenticate('A'))!),null)
})
