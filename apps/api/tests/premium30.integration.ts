import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {Pool} from 'pg'
import {Premium30Service} from '../src/premium30/service.ts'
import {StagingPayOS30} from '../src/premium30/payos-staging.ts'
import {readPremium30StagingConfig,legacyOrderCode,legacyLinkId} from '../src/premium30/policy.ts'
import {buildPremium30StagingApp,withPremium30Chapter,withPremium30WhatIf} from '../src/premium30/app.ts'
import {startJwtIssuer} from './jwks.ts'
import {synthetic,signer,checkout,response,webhook} from './payos-fixtures.ts'
import {createMultiCourseGame} from '../../../src/game/new-game.ts'
import {advance,roll,decide,canChoose} from '../../../src/game/engine.ts'
import {eventsForGame} from '../../../src/data/events.ts'
import {serializeLog} from '../../../src/game/log.ts'

test('independent Premium 30-day signed-mock staging on disposable PostgreSQL',async t=>{
 assert.equal(process.env.NODE_ENV,'test');assert.equal(process.env.EXE_ENV,'local-billing-test')
 const raw=process.env.EXE_PILOT_TEST_DATABASE_URL!,url=new URL(raw)
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/postgres')
 const admin=new Pool({connectionString:raw}),name='exe_p30_'+randomUUID().replaceAll('-','')
 assert.equal((await admin.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'exe_p30_%'")).rows[0].n,0)
 await admin.query('CREATE DATABASE "'+name+'" TEMPLATE template0');url.pathname='/'+name
 const root=new Pool({connectionString:url.href})
 const reader=new Pool({connectionString:url.href,onConnect:async c=>{await c.query('SET ROLE exe_p30_api')}})
 const writer=new Pool({connectionString:url.href,onConnect:async c=>{await c.query('SET ROLE exe_p30_fulfillment')}})
 const issuer=await startJwtIssuer()
 t.after(async()=>{await issuer.close();await reader.end();await writer.end();await root.end();await admin.query('DROP DATABASE "'+name+'"');await admin.query('DROP ROLE exe_p30_api,exe_p30_fulfillment');await admin.end()})
 await root.query('CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY)')
 const sql=await readFile(new URL('../drizzle-proposals/premium30/0000_premium30.PROPOSED.sql',import.meta.url),'utf8')
 await root.query(sql)
 const sqlHash=createHash('sha256').update(sql).digest('hex')
 await root.query('INSERT INTO premium30.migration_journal VALUES($1,$2)',['0000_premium30',sqlHash])
 const a=randomUUID(),b=randomUUID();await root.query('INSERT INTO auth.users VALUES($1),($2)',[a,b])
 await root.query('INSERT INTO premium30.buyers VALUES(1,$1)',[a])
 const cfg=readPremium30StagingConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PREMIUM30_MODE:'mock',EXE_PREMIUM30_DATABASE_URL:url.href,EXE_PREMIUM30_PURCHASES:'1'})!
 let now=new Date('2026-12-02T06:00:00Z'),posts=0
 const provider=new StagingPayOS30(cfg,synthetic,async(input,init)=>{
  assert.equal(new URL(String(input)).origin,'https://offline-premium30.invalid')
  assert.equal(init?.method,'POST');posts++
  const body=JSON.parse(String(init?.body))
  return response(checkout(body.orderCode,{amount:body.amount,virtualAccountNumber:''}))
 })
 let service=new Premium30Service(reader,writer,cfg,provider,()=>now)
 const app=buildPremium30StagingApp(service,issuer.config);t.after(()=>app.close())
 const headers=async(owner=a)=>({authorization:'Bearer '+await issuer.sign(owner)})
 const stats=async()=> (await root.query('SELECT attempts_used,purchases_enabled,(SELECT count(*)::int FROM premium30.orders) orders,(SELECT count(*)::int FROM premium30.inbox) inbox,(SELECT count(*)::int FROM premium30.receipts) receipts,(SELECT count(*)::int FROM premium30.entitlements) entitlements FROM premium30.settings')).rows[0]
 const signed=async(code:number,amount=29000,patch:Record<string,unknown>={})=>{
  const e=webhook(code,{amount,virtualAccountNumber:'',...patch});e.signature=(await signer.crypto.createSignatureFromObj(e.data,synthetic.checksumKey))!;return e
 }
 let id:string,code:number
 await t.test('schema, RLS/ACL and journal exist; default switches OFF and legacy namespace absent',async()=>{
  assert.deepEqual(await stats(),{attempts_used:0,purchases_enabled:false,orders:0,inbox:0,receipts:0,entitlements:0})
  assert.equal((await root.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='premium30' AND rowsecurity")).rows[0].n,10)
  assert.equal((await root.query("SELECT to_regnamespace('billing_pilot') n")).rows[0].n,null)
  assert.equal((await root.query('SELECT sha256 FROM premium30.migration_journal')).rows[0].sha256,sqlHash)
  await assert.rejects(()=>writer.query('UPDATE premium30.settings SET purchases_enabled=true'),{code:'42501'})
  await assert.rejects(()=>reader.query("INSERT INTO premium30.entitlements VALUES(null,null,null,'paid',now(),now(),null)"),{code:'42501'})
  await assert.rejects(()=>service.create(a,randomUUID(),'exe_premium_30d'),{code:'PURCHASES_PAUSED'})
  assert.equal(posts,0)
 })
 await t.test('guest cookie is signed/HttpOnly; backend computes preview, enforces quota and binds idempotency to input without signup',async()=>{
  let game=createMultiCourseGame('premium30-web-guest-fixture',0,1)
  for(let n=0;n<100;n++){
   if(game.phase==='event'){
    const choices=eventsForGame(game).find(e=>e.id===game.eventId)?.options.filter(o=>canChoose(game,o.id))??[]
    if(choices.length>=2)break
    game=decide(game,choices[0].id)
   }else if(game.phase==='rolling')game=roll(game)
   else game=advance(game)
  }
  assert.equal(game.phase,'event')
  const choices=eventsForGame(game).find(e=>e.id===game.eventId)!.options.filter(o=>canChoose(game,o.id))
  assert.ok(choices.length>=2)
  const original=JSON.stringify(game),guestApp=buildPremium30StagingApp(service,issuer.config,randomBytes(32))
  try{
   const first=await guestApp.inject({method:'GET',url:'/v1/premium30/access'})
   assert.equal(first.statusCode,200);assert.equal(first.json().remaining,2)
   const rawCookie=String(first.headers['set-cookie']);assert.match(rawCookie,/HttpOnly/);assert.match(rawCookie,/Secure/)
   const cookie=rawCookie.split(';')[0],requestId=randomUUID(),payload={requestId,log:serializeLog(game),optionId:choices[0].id}
   const run=(body:object)=>guestApp.inject({method:'POST',url:'/v1/premium30/what-if/preview',headers:{cookie},payload:body})
   const result=await run(payload);assert.equal(result.statusCode,200);assert.equal(result.json().remaining,1)
   assert.equal(result.json().result.cashDelta,decide(game,choices[0].id).portfolio.cash-game.portfolio.cash)
   assert.equal((await run(payload)).json().remaining,1)
   assert.equal((await run({...payload,optionId:choices[1].id})).statusCode,409)
   assert.equal((await run({...payload,requestId:randomUUID()})).json().remaining,0)
   assert.equal((await run({...payload,requestId:randomUUID()})).statusCode,429)
   assert.equal((await guestApp.inject({method:'GET',url:'/v1/premium30/access',headers:{cookie:cookie.slice(0,-1)+'!'}})).statusCode,403)
   assert.equal((await guestApp.inject({method:'POST',url:'/v1/premium30/orders',headers:{cookie},payload:{sku:'exe_premium_30d'}})).statusCode,401)
   assert.equal((await root.query('SELECT count(*)::int n FROM auth.users')).rows[0].n,2)
   assert.equal(JSON.stringify(game),original,'preview never mutates live state')
  }finally{await guestApp.close()}
 })
 await t.test('JWT, owner isolation, locked chapters and strict server price; forged success has no effect',async()=>{
  assert.equal((await app.inject({method:'GET',url:'/v1/premium30/access'})).statusCode,401)
  assert.equal((await app.inject({method:'GET',url:'/v1/premium30/access',headers:{authorization:'Bearer '+await issuer.sign(a,{},true)}})).statusCode,401)
  const forged=await app.inject({method:'POST',url:'/v1/premium30/orders',headers:{...await headers(),'idempotency-key':randomUUID()},payload:{sku:'exe_premium_30d',amount:1,paid:true}})
  assert.equal(forged.statusCode,400);assert.equal(posts,0)
  await assert.rejects(()=>service.authorizeChapter(a,'chapter-4'),{code:'PREMIUM_REQUIRED'})
  assert.equal((await service.access(b)).premium,false)
 })
 await t.test('Free quota 2/day, concurrency and retry dedupe; B has an independent quota',async()=>{
  const key=randomUUID();const first=await service.consumeWhatIf(a,key)
  assert.equal(first.remaining,1);assert.equal((await service.consumeWhatIf(a,key)).duplicate,true)
  const batch=await Promise.allSettled([service.consumeWhatIf(a,randomUUID()),service.consumeWhatIf(a,randomUUID())])
  assert.equal(batch.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(batch.filter(r=>r.status==='rejected').length,1)
  assert.equal((await service.consumeWhatIf(b,randomUUID())).remaining,1)
  let runs=0;await assert.rejects(()=>withPremium30WhatIf(service,a,randomUUID(),async()=>++runs),{code:'WHATIF_DAILY_LIMIT'});assert.equal(runs,0)
  await assert.rejects(()=>withPremium30Chapter(service,b,'chapter-5',async()=>++runs),{code:'PREMIUM_REQUIRED'});assert.equal(runs,0)
 })
 await t.test('Fresh retail order: concurrent same key creates exactly one provider request; B cannot purchase/read',async()=>{
  await root.query('UPDATE premium30.settings SET purchases_enabled=true')
  await assert.rejects(()=>service.create(b,randomUUID(),'exe_premium_30d'),{code:'PILOT_ALLOWLIST_REQUIRED'})
  const key=randomUUID(),orders=await Promise.all([service.create(a,key,'exe_premium_30d'),service.create(a,key,'exe_premium_30d')])
  id=orders[0].id;code=orders[0].orderCode
  assert.equal(posts,1);assert.equal(orders[1].id,id);assert.notEqual(code,legacyOrderCode)
  assert.notEqual((await service.order(a,id)).checkoutUrl,'https://pay.payos.vn/web/'+legacyLinkId)
  await assert.rejects(()=>service.order(b,id),{code:'ORDER_NOT_FOUND'})
  await assert.rejects(()=>service.create(a,randomUUID(),'exe_premium_30d'),{code:'ORDER_PENDING'})
  await root.query('UPDATE premium30.settings SET purchases_enabled=false')
 })
 await t.test('wrong signature, price, currency, recipient, VA, BIN, order/link and legacy proof all fail without ledger writes',async()=>{
  for(const patch of [{amount:1},{currency:'USD'},{accountNumber:'FOREIGN'},{virtualAccountNumber:'UNKNOWN_VA'},{bin:'970415'},{orderCode:code+1},{paymentLinkId:'wrong-link'},{orderCode:legacyOrderCode,paymentLinkId:legacyLinkId}]){
   const body=await signed(code,29000,patch)
   await assert.rejects(()=>service.webhook(body),{code:'INVALID_PROVIDER_PROOF'})
  }
 })
 await t.test('invalid signature and forced transaction failure never leave partial entitlement or paid order',async()=>{
  const valid=await signed(code)
  await assert.rejects(()=>service.webhook({...valid,signature:'0'.repeat(64)}),{code:'INVALID_PROVIDER_PROOF'})
  await root.query('ALTER TABLE premium30.entitlements ADD CONSTRAINT synthetic_rollback CHECK(false)')
  await assert.rejects(()=>service.webhook(valid),{code:'23514'})
  assert.equal((await stats()).inbox,0);assert.equal((await service.order(a,id)).status,'pending')
  await root.query('ALTER TABLE premium30.entitlements DROP CONSTRAINT synthetic_rollback')
 })
 await t.test('signed webhook with purchases OFF grants exactly 30 days; duplicate delivery cannot extend or cross owners',async()=>{
  const valid=await signed(code)
  const response=await app.inject({method:'POST',url:'/v1/premium30/webhooks/payos',payload:valid})
  assert.equal(response.statusCode,200);assert.equal(response.json().duplicate,false)
  const results=await Promise.all([service.webhook(valid),service.webhook(valid),service.webhook(valid)])
  assert.equal(results.filter(r=>!r.duplicate).length,0)
  assert.deepEqual(await stats(),{attempts_used:1,purchases_enabled:false,orders:1,inbox:1,receipts:1,entitlements:1})
  assert.equal((await service.order(a,id)).status,'paid')
  const access=await service.access(a);assert.equal(access.premium,true);assert.equal(access.expiresAt,new Date(+now+720*3600000).toISOString())
  assert.equal((await service.access(b)).premium,false)
  const aView=await app.inject({method:'GET',url:'/v1/premium30/access',headers:await headers(a)})
  const bView=await app.inject({method:'GET',url:'/v1/premium30/access',headers:await headers(b)})
  assert.equal(aView.json().premium,true);assert.equal(bView.json().premium,false)
  assert.equal((await app.inject({method:'GET',url:'/v1/premium30/orders/'+id,headers:await headers(b)})).statusCode,404)
  await assert.rejects(()=>service.order(b,id),{code:'ORDER_NOT_FOUND'})
  assert.equal((await service.authorizeChapter(a,'chapter-4')).authorized,true)
  assert.equal((await service.authorizeChapter(a,'chapter-5')).authorized,true)
  for(let n=0;n<6;n++)assert.equal((await service.consumeWhatIf(a,randomUUID())).remaining,null)
  const secondReference=await signed(code,29000,{reference:'different-signed-reference'})
  await assert.rejects(()=>service.webhook(secondReference),{code:'ORDER_ALREADY_SETTLED'})
  assert.equal(posts,1)
 })
 await t.test('restart/account switch does not transfer rights; exact expiry revokes access without cron or deleting saves',async()=>{
  service=new Premium30Service(reader,writer,cfg,provider,()=>now)
  assert.equal((await service.access(a)).premium,true);assert.equal((await service.access(b)).premium,false)
  now=new Date(+now+720*3600000-1);assert.equal((await service.access(a)).premium,true)
  now=new Date(+now+1);assert.equal((await service.access(a)).premium,false)
  await assert.rejects(()=>service.authorizeChapter(a,'chapter-4'),{code:'PREMIUM_REQUIRED'})
  assert.equal((await service.consumeWhatIf(a,randomUUID())).remaining,1)
  assert.equal((await stats()).entitlements,1,'expiry changes eligibility, never removes the audit trail')
 })
 await t.test('day rollover and refund/revoke mock are isolated to this disposable database',async()=>{
  now=new Date('2027-01-01T16:59:59Z');const key=randomUUID();await service.consumeWhatIf(b,key)
  now=new Date('2027-01-01T17:00:00Z');assert.equal((await service.consumeWhatIf(b,randomUUID())).remaining,1)
  await assert.rejects(()=>service.consumeWhatIf(b,key),{code:'REQUEST_ACCESS_EXPIRED'})
  // Mock a provider-confirmed reversal only in the disposable fixture, never a live admin grant path.
  await root.query('UPDATE premium30.entitlements SET revoked_at=now()');now=new Date('2026-12-03T06:00:00Z')
  assert.equal((await service.access(a)).premium,false)
  assert.equal(posts,1,'offline access checks cannot create any payment')
 })
})
