import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {Pool} from 'pg'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {initializePilotConnection} from '../src/billing/pilot-runtime.ts'
import {buildPilotApp} from '../src/billing/pilot-app.ts'
import {startJwtIssuer} from './jwks.ts'
import {synthetic,checkout,payment,response,webhook} from './payos-fixtures.ts'

test('pilot survives early webhook, commit unknown, service restart and free-tier failures',async t=>{
  const raw=process.env.EXE_PILOT_TEST_DATABASE_URL!;assert.equal(new URL(raw).hostname,'127.0.0.1')
  const admin=new Pool({connectionString:raw}),name='exe_pilot_failure_'+randomUUID().replaceAll('-','')
  await admin.query('CREATE DATABASE "'+name+'" TEMPLATE template0');const u=new URL(raw);u.pathname='/'+name
  const db=new Pool({connectionString:u.href})
  await db.query("CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY)")
  await db.query(await readFile(new URL('../drizzle-proposals/pilot/0000_billing_pilot.PROPOSED.sql',import.meta.url),'utf8'))
  await db.query(await readFile(new URL('../drizzle-proposals/pilot/0001_order_outcomes.PROPOSED.sql',import.meta.url),'utf8'))
  const reader=new Pool({connectionString:u.href,onConnect:c=>initializePilotConnection(c,'api')}),writer=new Pool({connectionString:u.href,onConnect:c=>initializePilotConnection(c,'fulfillment')})
  t.after(async()=>{await reader.end();await writer.end();await db.end();await admin.query('DROP DATABASE "'+name+'"');await admin.query('DROP ROLE exe_billing_api_login,exe_billing_fulfillment_login,exe_billing_api,exe_billing_fulfillment');await admin.end()})
  const a=randomUUID(),b=randomUUID(),c=randomUUID(),cfg=readPilotConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'failure-fixture',EXE_PILOT_EPOCH:'202611290005',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test',EXE_PILOT_PURCHASES:'1'})!
  await db.query('INSERT INTO auth.users SELECT unnest($1::uuid[])',[[a,b,c]]);await db.query('INSERT INTO billing_pilot.buyers(slot,user_id) VALUES(1,$1),(2,$2)',[a,b]);await db.query('UPDATE billing_pilot.settings SET channel=$1,epoch=$2,purchases_enabled=true',[cfg.channel,cfg.epoch])
  let creates=0,gets=0,early=false,rateLimited=false,pending=false,delay:Promise<void>|undefined,service:PilotBilling
  const provider=PilotPayOSProvider.mock(cfg,synthetic,async(input,init)=>{
    assert.equal(new URL(String(input)).origin,'https://offline-payos.invalid')
    if(init?.method==='POST'){
      creates++;const n=JSON.parse(String(init.body)).orderCode
      if(early)await service.webhook(webhook(n))
      return response(checkout(n))
    }
    gets++;if(delay)await delay
    if(rateLimited)return new Response('{}',{status:429,headers:{'retry-after':'30'}})
    const n=Number(String(input).split('/').at(-1)!.replace('link-',''))
    return response(payment(n,pending?{status:'PENDING',amountPaid:0,amountRemaining:29000,transactions:[]}:{}))
  })
  service=new PilotBilling(reader,writer,cfg,provider)
  let first:{id:string;orderCode:number},second:{id:string;orderCode:number;status:string}
  await t.test('create claim commit succeeds but response is lost: no provider POST on retry',async()=>{
    let lose=true
    const fault=new Proxy(writer,{get(target,key){if(key==='connect')return async()=>{const client=await target.connect();return new Proxy(client,{get(c,k){if(k==='query')return async(...args:unknown[])=>{const result=await Reflect.apply(c.query,c,args);if(args[0]==='COMMIT'&&lose){lose=false;throw Error('synthetic COMMIT response lost')}return result};const v=Reflect.get(c,k);return typeof v==='function'?v.bind(c):v}})};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value}})
    const ambiguous=new PilotBilling(reader,fault,cfg,provider),key=randomUUID()
    await assert.rejects(()=>ambiguous.create(a,key));assert.equal(creates,0)
    first=(await service.create(a,key)).order!;assert.equal(first.id,(await service.orders(a)).orders[0].id);assert.equal(creates,0)
    assert.equal((await service.entitlements(a)).entitlements.length,0)
    // The claim exists; unknown outcome must stay creating until signed proof, never POST again.
    await service.webhook(webhook(first.orderCode));assert.equal((await service.entitlements(a)).entitlements.length,1)
  })
  await t.test('webhook before create response settles once and late create cannot overwrite paid',async()=>{
    early=true;const key=randomUUID();second=(await service.create(b,key)).order!;early=false
    assert.equal(second.status,'paid');assert.equal((await service.entitlements(b)).entitlements.length,1)
    await service.create(b,key);assert.equal(creates,1)
    assert.equal((await db.query('SELECT attempts_used FROM billing_pilot.settings')).rows[0].attempts_used,2)
    await assert.rejects(()=>service.create(c,randomUUID()))
  })
  await t.test('revoked old paid proof never reactivates; restart requires no worker',async()=>{
    await db.query('BEGIN');await db.query("UPDATE billing_pilot.orders SET status='refunded' WHERE id=$1",[first.id]);await db.query("UPDATE billing_pilot.entitlements SET status='revoked',source_status='refunded' WHERE source_order_id=$1",[first.id]);await db.query('COMMIT')
    service=new PilotBilling(reader,writer,cfg,provider);await service.webhook(webhook(first.orderCode))
    assert.equal((await service.entitlements(a)).entitlements[0].status,'revoked')
  })
  await t.test('pending/429/lease survives restart without creating new checkout',async()=>{
    // Disposable-only reset to the second order's pre-settlement checkpoint, retaining immutable code/cap.
    await db.query('BEGIN');await db.query('DELETE FROM billing_pilot.entitlements WHERE user_id=$1',[b]);await db.query('UPDATE billing_pilot.orders SET fulfilled_at=NULL,receipt_key=NULL,status=\'pending\',next_check_at=NULL WHERE id=$1',[second.id]);await db.query('DELETE FROM billing_pilot.receipts WHERE order_id=$1',[second.id]);await db.query('DELETE FROM billing_pilot.inbox WHERE order_code=$1',[second.orderCode]);await db.query('COMMIT')
    rateLimited=true;await service.reconcile(b,second.id);rateLimited=false
    const row=(await db.query('SELECT next_check_at,lease_until FROM billing_pilot.orders WHERE id=$1',[second.id])).rows[0]
    assert.ok(row.next_check_at.getTime()-Date.now()>20000);assert.equal(row.lease_until,null)
    const before=gets;service=new PilotBilling(reader,writer,cfg,provider);await service.reconcile(b,second.id);assert.equal(gets,before)
    await db.query('UPDATE billing_pilot.orders SET next_check_at=NULL WHERE id=$1',[second.id]);pending=true
    let release!:()=>void;delay=new Promise<void>(r=>{release=r})
    const one=service.reconcile(b,second.id),deadline=Date.now()+3000;while(gets===before&&Date.now()<deadline)await new Promise(r=>setTimeout(r,1))
    assert.ok(gets>before,'bounded provider start wait expired')
    await service.reconcile(b,second.id);release();await one;delay=undefined;pending=false
    assert.equal(gets,before+1);assert.equal((await service.order(b,second.id)).order.status,'pending');assert.equal(creates,1)
    await db.query("UPDATE billing_pilot.orders SET lease_until=now()-interval '1 second',next_check_at=NULL WHERE id=$1",[second.id]);await service.reconcile(b,second.id)
    assert.equal((await service.entitlements(b)).entitlements[0].status,'active')
  })
  await t.test('database unavailable gives no success and invalid billing JWT never reaches owner data',async()=>{
    const dead=new Pool({host:'127.0.0.1',port:1,database:'postgres',connectionTimeoutMillis:100})
    try{await assert.rejects(()=>new PilotBilling(dead,dead,cfg,provider).webhook(webhook(second.orderCode)))}finally{await dead.end()}
    const issuer=await startJwtIssuer(),app=buildPilotApp(service,cfg,issuer.config)
    try{
      for(const claims of [{iss:'https://wrong.example/auth/v1'},{aud:'wrong'},{exp:1},{sub:'invalid'}, {role:'service_role'}, {is_anonymous:true}]){
        const auth='Bearer '+await issuer.sign(b,claims);assert.equal((await app.inject({url:'/v1/billing/orders',headers:{authorization:auth}})).statusCode,401)
      }
      assert.equal((await app.inject({url:'/v1/billing/orders',headers:{authorization:'Bearer '+await issuer.sign(b,{},true)}})).statusCode,401)
    }finally{await app.close();await issuer.close()}
    assert.equal(creates,1)
  })
})
