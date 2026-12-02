import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { readPilotConfig } from '../src/billing/pilot-config.ts'
import { PilotBilling } from '../src/billing/pilot-service.ts'
import { PilotPayOSProvider } from '../src/billing/pilot-provider.ts'
import { buildPilotApp } from '../src/billing/pilot-app.ts'
import { startJwtIssuer } from './jwks.ts'
import { initializePilotConnection } from '../src/billing/pilot-runtime.ts'
import { checkout, payment, response, synthetic, webhook } from './payos-fixtures.ts'

test('dedicated pilot ledger, restricted roles, signed mock payments and recovery', async t => {
  const raw=process.env.EXE_PILOT_TEST_DATABASE_URL
  assert.ok(raw && new URL(raw).hostname==='127.0.0.1' && new URL(raw).pathname==='/postgres')
  const admin=new Pool({connectionString:raw}), name='exe_pilot_'+randomUUID().replaceAll('-','')
  await admin.query('CREATE DATABASE "'+name+'" TEMPLATE template0')
  const url=new URL(raw);url.pathname='/'+name
  const db=new Pool({connectionString:url.href})
  await db.query("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); DO $$BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; END$$")
  await db.query(await readFile(new URL('../drizzle-proposals/pilot/0000_billing_pilot.PROPOSED.sql',import.meta.url),'utf8'))
  await db.query(await readFile(new URL('../drizzle-proposals/pilot/0001_order_outcomes.PROPOSED.sql',import.meta.url),'utf8'))
  const reader=new Pool({connectionString:url.href,onConnect:c=>initializePilotConnection(c,'api')}), writer=new Pool({connectionString:url.href,onConnect:c=>initializePilotConnection(c,'fulfillment')})
  t.after(async()=>{await reader.end();await writer.end();await db.end();await admin.query('DROP DATABASE "'+name+'"');await admin.query('DROP ROLE exe_billing_api_login,exe_billing_fulfillment_login,exe_billing_api,exe_billing_fulfillment');await admin.end()})
  const a=randomUUID(),b=randomUUID(),c=randomUUID()
  await db.query('INSERT INTO auth.users SELECT unnest($1::uuid[])',[[a,b,c]])
  await db.query('INSERT INTO billing_pilot.buyers(slot,user_id) VALUES(1,$1),(2,$2)',[a,b])
  const cfg=readPilotConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',
    EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'pilot-fixture',EXE_PILOT_EPOCH:'202611290001',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test',EXE_PILOT_PURCHASES:'1'})!
  await db.query('UPDATE billing_pilot.settings SET channel=$1,epoch=$2,purchases_enabled=true',[cfg.channel,cfg.epoch])
  let creates=0,gets=0,lost=false,patch:Record<string,unknown>={}
  const provider=PilotPayOSProvider.mock(cfg,{...synthetic},async(_input,init)=>{
    if(init?.method==='POST'){creates++;const n=JSON.parse(String(init.body)).orderCode;if(lost)throw Error('lost response');return response(checkout(n))}
    gets++;const n=Number(String(_input).split('/').at(-1)!.replace('link-',''));return response(payment(n,patch))
  })
  const service=new PilotBilling(reader,writer,cfg,provider)
  let first:{id:string;orderCode:number}, second:{id:string;orderCode:number;status:string}
  await t.test('third buyer rejected; concurrent taps preserve one checkout and backup gate',async()=>{
    await assert.rejects(()=>service.create(c,randomUUID()))
    const key=randomUUID(),results=await Promise.all(Array.from({length:5},()=>service.create(a,key)))
    assert.equal(new Set(results.map(x=>x.order!.id)).size,1);assert.equal(creates,1)
    assert.ok(results.every(x=>!x.order!.checkoutUrl))
    first=results[0].order!
  })
  await t.test('RLS roles cannot grant rights, alter backup release or leak owners',async()=>{
    assert.equal((await writer.query('SHOW statement_timeout')).rows[0].statement_timeout,'5s')
    assert.equal((await reader.query('SHOW statement_timeout')).rows[0].statement_timeout,'5s')
    assert.equal((await reader.query('SELECT * FROM billing_pilot.orders')).rowCount,0)
    for(const sql of ["UPDATE billing_pilot.orders SET status='paid'",'INSERT INTO billing_pilot.entitlements(user_id,sku,source_order_id) VALUES($1,\'exe_premium_lifetime\',$2)']) {
      await assert.rejects(()=>reader.query(sql,sql.startsWith('INSERT')?[a,first.id]:[]),{code:'42501'})
    }
    await assert.rejects(()=>writer.query('UPDATE billing_pilot.orders SET released=true'),{code:'42501'})
    await assert.rejects(()=>writer.query('INSERT INTO billing_pilot.entitlements(user_id,sku,source_order_id) VALUES($1,$2,$3)',[a,'exe_premium_lifetime',first.id]),{code:'23503'})
    await assert.rejects(()=>service.order(b,first.id),{code:'ORDER_NOT_FOUND'})
    const roles=await db.query("SELECT rolname,rolsuper,rolbypassrls,rolcreatedb FROM pg_roles WHERE rolname IN ('exe_billing_api','exe_billing_fulfillment')")
    assert.ok(roles.rows.every(r=>!r.rolsuper&&!r.rolbypassrls&&!r.rolcreatedb))
  })
  await t.test('signed webhook verification and registration probe never grant forged success',async()=>{
    await service.webhook(webhook(123,{amount:3000}))
    for(const bad of [{...webhook(first.orderCode),signature:'0'.repeat(64)},webhook(first.orderCode,{currency:'USD'}),webhook(first.orderCode,{amount:1}),webhook(first.orderCode,{accountNumber:'wrong'})]) await assert.rejects(()=>service.webhook(bad))
    assert.equal((await service.entitlements(a)).entitlements.length,0)
    await db.query('UPDATE billing_pilot.orders SET released=true WHERE id=$1',[first.id])
    assert.ok((await service.order(a,first.id)).order.checkoutUrl)
  })
  await t.test('Pending GET, throttle, lost webhook reconciliation and concurrent duplicate delivery',async()=>{
    for(const [providerStatus,status] of [['CANCELLED','cancelled'],['FAILED','failed'],['EXPIRED','expired']]){
      patch={status:providerStatus,amountPaid:0,amountRemaining:29000,transactions:[]}
      await db.query('UPDATE billing_pilot.orders SET next_check_at=NULL WHERE id=$1',[first.id])
      const observed=(await service.reconcile(a,first.id)).order
      assert.equal(observed.status,status);assert.equal(observed.checkoutUrl,undefined);assert.equal(observed.awaitingBackup,false)
      assert.equal((await new PilotBilling(reader,writer,cfg,provider).order(a,first.id)).order.status,status,'terminal state is durable across process restart')
      assert.equal((await service.entitlements(a)).entitlements.length,0)
    }
    await db.query('UPDATE billing_pilot.orders SET next_check_at=NULL WHERE id=$1',[first.id])
    patch={status:'PENDING',amountPaid:0,amountRemaining:29000,transactions:[]}
    assert.equal((await service.reconcile(a,first.id)).order.status,'expired','Pending cannot erase an already observed terminal status')
    const before=gets;await service.reconcile(a,first.id);assert.equal(gets,before)
    await db.query('UPDATE billing_pilot.orders SET next_check_at=NULL WHERE id=$1',[first.id])
    patch={}
    await Promise.all([service.reconcile(a,first.id),service.webhook(webhook(first.orderCode)),service.webhook(webhook(first.orderCode))])
    assert.equal((await service.entitlements(a)).entitlements[0].status,'active')
    assert.equal((await db.query('SELECT count(*)::int n FROM billing_pilot.entitlements')).rows[0].n,1)
    assert.equal((await service.create(a,randomUUID())).kind,'alreadyOwned')
  })
  await t.test('ambiguous create never repeats POST; currency-unproven stays Pending until signed webhook',async()=>{
    lost=true;const key=randomUUID(),result=await service.create(b,key);lost=false;second=result.order!
    assert.equal(second.status,'creating');const before=creates
    await service.create(b,key);assert.equal(creates,before)
    assert.equal((await service.reconcile(b,second.id)).order.status,'creating')
    assert.equal((await service.entitlements(b)).entitlements.length,0)
    assert.equal((await db.query('SELECT attempts_used FROM billing_pilot.settings')).rows[0].attempts_used,2)
  })
  await t.test('commit failure rolls back entitlement, inbox survives and owner-driven recovery drains it',async()=>{
    await db.query("CREATE FUNCTION billing_pilot.qa_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'QA rollback'; END$$; CREATE CONSTRAINT TRIGGER qa_fault AFTER INSERT ON billing_pilot.entitlements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_pilot.qa_fail()")
    assert.equal((await service.webhook(webhook(second.orderCode))).pending,true)
    assert.equal((await service.entitlements(b)).entitlements.length,0)
    assert.equal((await service.order(b,second.id)).order.status,'creating')
    await db.query('DROP TRIGGER qa_fault ON billing_pilot.entitlements; DROP FUNCTION billing_pilot.qa_fail()')
    assert.equal((await service.reconcile(b,second.id)).order.status,'paid')
  })
  await t.test('kill switch keeps restore and callback available; old receipts cannot undo refund',async()=>{
    await db.query('UPDATE billing_pilot.settings SET purchases_enabled=false')
    assert.equal((await service.entitlements(a)).entitlements[0].status,'active')
    const c=await db.connect()
    try {await c.query('BEGIN');await c.query("UPDATE billing_pilot.orders SET status='refunded' WHERE id=$1",[first.id]);await c.query("UPDATE billing_pilot.entitlements SET status='revoked',source_status='refunded' WHERE source_order_id=$1",[first.id]);await c.query('COMMIT')} finally{c.release()}
    await service.webhook(webhook(first.orderCode))
    assert.equal((await service.entitlements(a)).entitlements[0].status,'revoked')
  })
  await t.test('route auth, strict contract and no fake success or gameplay endpoints',async()=>{
    const issuer=await startJwtIssuer(),app=buildPilotApp(service,cfg,issuer.config)
    try {
      assert.equal((await app.inject({url:'/v1/billing/orders'})).statusCode,401)
      const authorization='Bearer '+await issuer.sign(a)
      assert.equal((await app.inject({url:'/v1/billing/orders/'+second.id,headers:{authorization}})).statusCode,404)
      assert.equal((await app.inject({method:'POST',url:'/v1/billing/orders',headers:{authorization,'idempotency-key':randomUUID()},payload:{sku:'exe_premium_lifetime',catalogVersion:1,amount:1}})).statusCode,400)
      for(const url of ['/v1/game-sessions','/v1/billing/orders/'+first.id+'/fake-complete']) assert.equal((await app.inject({method:'POST',url,headers:{authorization},payload:{outcome:'success'}})).statusCode,404)
      assert.equal((await app.inject({url:'/billing/return?success=true'})).statusCode,200)
      assert.equal((await app.inject({url:'/ready'})).statusCode,200)
    } finally {await app.close();await issuer.close()}
  })
  await t.test('account deletion cannot transfer entitlement or revive an orphaned order',async()=>{
    await db.query('DELETE FROM auth.users WHERE id=$1',[a])
    assert.equal((await service.entitlements(a)).entitlements.length,0)
    await assert.rejects(()=>service.order(a,first.id))
    await service.webhook(webhook(first.orderCode))
    assert.equal((await service.entitlements(c)).entitlements.length,0)
    assert.equal((await db.query('SELECT user_id FROM billing_pilot.orders WHERE id=$1',[first.id])).rows[0].user_id,null)
  })
})
