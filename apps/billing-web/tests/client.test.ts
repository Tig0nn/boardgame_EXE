import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createPilotApi,pilotClientConfig,parsePilotOrder} from '../src/api.ts'
import {createPilotStore} from '../src/state.ts'

const config={origin:'https://billing.example.test',authUrl:'https://whafkpoyjevhicmsfwtr.supabase.co',key:'sb_publishable_public_fixture'}
const order={id:randomUUID(),orderCode:2026120100011,sku:'exe_premium_lifetime',amountVnd:29000,currency:'VND',status:'pending',awaitingBackup:false,retryAfterMs:5000,checkoutUrl:'https://pay.payos.vn/web/link-test'}

test('missing configuration, disabled mode and secret-shaped keys fail closed before Auth/network',()=>{
  for(const input of [{},{enabled:'0',key:config.key},{enabled:'1',key:'sb_secret_fixture'},{enabled:'1',key:config.key,project:'wrong'}]){
    assert.equal(pilotClientConfig({origin:config.origin,project:'whafkpoyjevhicmsfwtr',...input}),null)
  }
})
test('Web client uses dedicated realm, fixed SKU and validated checkout; ignores redirect claims',async()=>{
  assert.equal(pilotClientConfig({enabled:'1',project:'other',origin:config.origin,key:config.key}),null)
  assert.equal(pilotClientConfig({enabled:'1',project:'whafkpoyjevhicmsfwtr',origin:'https://exe-staging-backend.onrender.com',key:config.key}),null)
  let request:RequestInit|undefined
  const api=createPilotApi(config,async()=>'public-synthetic-token',async(_url,options)=>{request=options;return Response.json({kind:'order',order})})
  assert.equal((await api.buy(randomUUID())).kind,'order')
  assert.deepEqual(JSON.parse(String(request!.body)),{sku:'exe_premium_lifetime',catalogVersion:1})
  for(const patch of [{amountVnd:1},{currency:'USD'},{checkoutUrl:'https://attacker.invalid'},{status:'paid',checkoutUrl:order.checkoutUrl}])assert.throws(()=>parsePilotOrder({...order,...patch}))
  api.close();await assert.rejects(()=>api.buy(randomUUID()))
})

test('Web purchase store serializes double-tap, preserves retry key and clears rights on account switch',async()=>{
  let calls=0,offline=false;const keys:string[]=[]
  const api=createPilotApi(config,async()=>'synthetic',async(url,options)=>{
    const path=new URL(String(url)).pathname
    if(path.endsWith('/products'))return Response.json({products:[{...order,environment:'pilot',purchasable:true}]})
    if(path.endsWith('/entitlements/me'))return Response.json({entitlements:[]})
    if(options?.method==='POST'&&path.endsWith('/orders')){calls++;keys.push((options.headers as Record<string,string>)['Idempotency-Key']);if(offline)throw Error('offline');return Response.json({kind:'order',order})}
    return Response.json({orders:[]})
  })
  const store=createPilotStore(api,randomUUID);await store.restore();offline=true;await store.buy();offline=false
  await Promise.all([store.buy(),store.buy()]);assert.equal(calls,2);assert.equal(keys[0],keys[1]);assert.equal(store.getSnapshot().phase,'pending')
  store.dispose();assert.deepEqual(store.getSnapshot().rights,[]);assert.equal(store.getSnapshot().order,undefined)
})
