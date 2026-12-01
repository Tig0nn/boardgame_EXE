import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {Pool,Client} from 'pg'
import {loadBillingMigration,runBillingMigration,migrationHash} from '../src/billing/migration-runner.ts'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {initializePilotConnection} from '../src/billing/pilot-runtime.ts'
import {buildPilotApp} from '../src/billing/pilot-app.ts'
import {registerPilotWeb} from '../src/billing/pilot-web.ts'
import {startJwtIssuer} from './jwks.ts'
import {synthetic,checkout,payment,response,webhook} from './payos-fixtures.ts'
import {createPilotApi} from '../../billing-web/src/api.ts'
import {createPilotStore} from '../../billing-web/src/state.ts'

test('independent internal pilot: real SQL migration, Web HTTP/JWT, official SDK mock and durable fulfillment',async t=>{
  const raw=process.env.EXE_PILOT_TEST_DATABASE_URL!
  assert.equal(process.env.NODE_ENV,'test');assert.equal(process.env.EXE_ENV,'local-billing-test')
  assert.equal(new URL(raw).hostname,'127.0.0.1');assert.equal(new URL(raw).pathname,'/postgres')
  const admin=new Pool({connectionString:raw}),name='exe_pilot_independent_'+randomUUID().replaceAll('-','')
  await admin.query('CREATE DATABASE "'+name+'" OWNER postgres TEMPLATE template0')
  const address=(role:string)=>{const u=new URL(raw);u.username=role;u.password='';u.pathname='/'+name;return u.href}
  const root=new Pool({connectionString:address('local_root')}),migration=new Client({connectionString:address('postgres')});await migration.connect()
  await root.query('CREATE SCHEMA auth AUTHORIZATION supabase_admin;GRANT USAGE,CREATE ON SCHEMA auth TO supabase_auth_admin;CREATE TABLE auth.users(id uuid PRIMARY KEY);ALTER TABLE auth.users OWNER TO supabase_auth_admin;ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;GRANT USAGE ON SCHEMA auth TO postgres;GRANT ALL ON auth.users TO postgres')
  const artifact=await loadBillingMigration(resolve(import.meta.dirname,'../drizzle-proposals/pilot')),dir=await mkdtemp(join(tmpdir(),'exe-independent-e2e-')),approval=join(dir,'approval.json'),source='a'.repeat(40)
  const options={projectRef:'whafkpoyjevhicmsfwtr',connectionUrl:address('postgres'),localTest:true,sourceCommit:source}
  const cleanup:Array<()=>Promise<unknown>>=[]
  t.after(async()=>{for(const close of cleanup.reverse())await close();await migration.end();await root.end();await admin.query('DROP DATABASE "'+name+'"');await admin.query('DROP ROLE IF EXISTS exe_billing_api_login,exe_billing_fulfillment_login,exe_billing_api,exe_billing_fulfillment');await admin.end()})
  const authorize=async()=>{const p=await runBillingMigration(migration,artifact,options);await writeFile(approval,JSON.stringify({format:'EXE_INDEPENDENT_INTERNAL_PILOT_APPROVAL_V1',action:'apply-empty-independent-billing-pilot',projectRef:options.projectRef,sqlHash:migrationHash,sourceCommit:source,issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),synthetic:true,preflightSha256:'preflightSha256'in p?p.preflightSha256:'',maxBuyers:2,maxCheckoutAttempts:2,amountVnd:29000,acceptNoVerifiedDisasterRecovery:true,requireEmptyBillingRealm:true,v5Status:'CHECKPOINT_BLOCKED'}))}
  const apply={...options,action:'apply' as const,independentApprovalPath:approval}
  await t.test('legacy gate stays required; independent approval blocks nonempty Auth/public before SQL',async()=>{
    await assert.rejects(()=>runBillingMigration(migration,artifact,{...options,action:'apply'}),/APPROVAL/)
    await root.query('ALTER ROLE postgres NOBYPASSRLS')
    await assert.rejects(()=>runBillingMigration(migration,artifact,options),{code:'42501'},'Auth RLS cannot disguise existing users as an empty realm')
    // Match managed migration principal: BYPASSRLS, still non-superuser/NOINHERIT.
    await root.query('ALTER ROLE postgres BYPASSRLS')
    await root.query('INSERT INTO auth.users VALUES($1)',[randomUUID()]);await authorize();await assert.rejects(()=>runBillingMigration(migration,artifact,apply),/EMPTY_INDEPENDENT/);await root.query('DELETE FROM auth.users')
    await root.query('CREATE TABLE public.qa_existing(id int)');await authorize();await assert.rejects(()=>runBillingMigration(migration,artifact,apply),/EMPTY_INDEPENDENT/);await root.query('DROP TABLE public.qa_existing')
    await authorize()
    const fault=new Proxy(migration,{get(target,key){if(key==='query')return(...args:unknown[])=>{if(typeof args[0]==='string'&&args[0].startsWith('INSERT INTO billing_pilot.migration_journal'))throw Error('synthetic journal failure');return Reflect.apply(target.query,target,args)};return Reflect.get(target,key)}})
    await assert.rejects(()=>runBillingMigration(fault,artifact,apply),/synthetic journal failure/)
    assert.equal((await root.query("SELECT to_regnamespace('billing_pilot') n")).rows[0].n,null)
    assert.equal((await root.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'exe_billing_%'")).rows[0].n,0)
    await authorize();assert.equal((await runBillingMigration(migration,artifact,apply)).status,'APPLIED');assert.equal((await runBillingMigration(migration,artifact,apply)).status,'NOOP')
    assert.equal((await root.query('SELECT count(*)::int n FROM billing_pilot.migration_journal')).rows[0].n,2)
  })
  const reader=new Pool({connectionString:address('local_root'),onConnect:c=>initializePilotConnection(c,'api')}),writer=new Pool({connectionString:address('local_root'),onConnect:c=>initializePilotConnection(c,'fulfillment')})
  const cfg=readPilotConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',EXE_PILOT_PROJECT_REF:options.projectRef,EXE_PILOT_CHANNEL:'independent-web-fixture',EXE_PILOT_EPOCH:'202612010007',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test',EXE_PILOT_PURCHASES:'1',EXE_PILOT_CHECKOUT_POLICY:'independent_internal',EXE_PILOT_INDEPENDENT_APPROVAL:'owner-approved-two-buyer-independent-pilot'})!
  const a=randomUUID(),b=randomUUID(),outside=randomUUID();await root.query('INSERT INTO auth.users SELECT unnest($1::uuid[])',[[a,b,outside]]);await root.query('INSERT INTO billing_pilot.buyers VALUES(1,$1),(2,$2)',[a,b]);await root.query('UPDATE billing_pilot.settings SET channel=$1,epoch=$2,purchases_enabled=true',[cfg.channel,cfg.epoch])
  let creates=0,paid=false,cancelled=false
  const provider=PilotPayOSProvider.mock(cfg,synthetic,async(input,init)=>{
    assert.equal(new URL(String(input)).origin,'https://offline-payos.invalid')
    if(init?.method==='POST'){creates++;return response(checkout(JSON.parse(String(init.body)).orderCode))}
    const code=Number(String(input).split('/').at(-1)!.replace('link-',''))
    return response(payment(code,paid?{}:{status:cancelled?'CANCELLED':'PENDING',amountPaid:0,amountRemaining:29000,transactions:[]}))
  })
  let service=new PilotBilling(reader,writer,cfg,provider)
  const issuer=await startJwtIssuer(),app=buildPilotApp(service,cfg,issuer.config)
  await registerPilotWeb(app,cfg,resolve(import.meta.dirname,'../../billing-web/dist'))
  // Synthetic Auth and completion controls are local test-only routes; absent from production app.
  app.post('/qa/auth',async req=>{
    const {email}=(req.body??{}) as {email?:string};const user=email==='outside@example.test'?outside:email==='second@example.test'?b:a
    // Stay outside the SDK refresh margin; a refresh must never default to buyer A.
    return{access_token:await issuer.sign(user,{exp:Math.floor(Date.now()/1000)+3600}),token_type:'bearer',expires_in:3600,refresh_token:'synthetic-refresh',user:{id:user,email:email??'buyer@example.test',aud:'authenticated',role:'authenticated',created_at:new Date().toISOString()}}
  })
  app.post('/qa/settle',async()=>{paid=true;const o=(await service.orders(a)).orders[0];await service.webhook(webhook(o.orderCode));return{status:'synthetic-paid'}})
  const origin=await app.listen({host:'127.0.0.1',port:0})
  const browserCheck=async(phase:string)=>{
    const browserScript=resolve(import.meta.dirname,'../../../scripts/qa/payment-browser.mjs')
    const {stdout}=await promisify(execFile)(process.execPath,[browserScript,phase],{env:{...process.env,EXE_LOCAL_BILLING_ORIGIN:origin},timeout:120000,maxBuffer:1024*1024})
    assert.match(stdout,/PAYMENT_BROWSER_PASS/)
  }
  cleanup.push(async()=>{await app.close();await issuer.close();await reader.end();await writer.end()})
  const clientConfig={origin:cfg.returnOrigin,authUrl:'https://whafkpoyjevhicmsfwtr.supabase.co',key:'sb_publishable_public_fixture'}
  let offline=false
  const send:typeof fetch=async(url,init)=>{assert.equal(new URL(String(url)).origin,cfg.returnOrigin);if(offline)throw Error('mock offline');return fetch(origin+new URL(String(url)).pathname+new URL(String(url)).search,init)}
  const store=createPilotStore(createPilotApi(clientConfig,()=>issuer.sign(a),send),randomUUID)
  cleanup.push(async()=>store.dispose())
  let orderId:string,orderCode:number
  await t.test('unauthenticated, forged price and outsider blocked; one order and checkout after concurrent taps',async()=>{
    assert.equal((await fetch(origin+'/v1/billing/orders')).status,401)
    await assert.rejects(()=>service.create(outside,randomUUID()),{code:'PILOT_ALLOWLIST_REQUIRED'})
    const forged=await fetch(origin+'/v1/billing/orders',{method:'POST',headers:{Authorization:'Bearer '+await issuer.sign(a),'Idempotency-Key':randomUUID(),'Content-Type':'application/json'},body:JSON.stringify({sku:'exe_premium_lifetime',catalogVersion:1,amount:1})});assert.equal(forged.status,400)
    if(process.env.EXE_PAYMENT_BROWSER==='1')await browserCheck('create')
    await store.restore();await Promise.all([store.buy(),store.buy()]);assert.equal(creates,1)
    const o=store.getSnapshot().order!;orderId=o.id;orderCode=o.orderCode;assert.equal(o.awaitingBackup,false);assert.match(o.checkoutUrl!,/^https:\/\/pay.payos.vn\/web\//)
    assert.equal((await root.query('SELECT released FROM billing_pilot.orders WHERE id=$1',[o.id])).rows[0].released,false,'no release/backup checkpoint was fabricated')
  })
  await t.test('invalid signature, wrong amount and forged redirect never grant; network interruption preserves order',async()=>{
    for(const body of [{...webhook(orderCode),signature:'0'.repeat(64)},webhook(orderCode,{amount:1}),webhook(orderCode,{currency:'USD'}),webhook(orderCode,{accountNumber:'other'})])await assert.rejects(()=>service.webhook(body))
    assert.equal((await fetch(origin+'/billing/return?paid=true')).status,200);assert.deepEqual((await service.entitlements(a)).entitlements,[])
    offline=true;await store.check();offline=false;assert.equal(store.getSnapshot().order!.id,orderId);assert.equal(creates,1)
  })
  if(process.env.EXE_PAYMENT_BROWSER==='1')await t.test('compiled desktop/mobile UI preserves Pending across refresh/login without granting rights',()=>browserCheck('pending'))
  await t.test('lost webhook reconciles and duplicate proof grants exactly once; process restart restores rights',async()=>{
    paid=true;await root.query('UPDATE billing_pilot.orders SET next_check_at=NULL WHERE id=$1',[orderId]);await store.check();assert.equal(store.getSnapshot().phase,'owned')
    await Promise.all([service.webhook(webhook(orderCode)),service.webhook(webhook(orderCode))])
    assert.equal((await root.query('SELECT count(*)::int n FROM billing_pilot.receipts')).rows[0].n,1);assert.equal((await root.query('SELECT count(*)::int n FROM billing_pilot.entitlements')).rows[0].n,1)
    service=new PilotBilling(reader,writer,cfg,provider);assert.equal((await service.entitlements(a)).entitlements[0].status,'active');assert.equal((await service.create(a,randomUUID())).kind,'alreadyOwned')
    await assert.rejects(()=>service.order(b,orderId),{code:'ORDER_NOT_FOUND'});assert.equal(await store.require('advanced_analysis'),true)
  })
  await t.test('cancelled order stays durable without rights; kill switch preserves recovery',async()=>{
    paid=false;cancelled=true;const order=(await service.create(b,randomUUID())).order!;assert.equal(creates,2)
    assert.equal((await service.reconcile(b,order.id)).order.status,'cancelled');assert.deepEqual((await service.entitlements(b)).entitlements,[])
    await root.query('UPDATE billing_pilot.settings SET purchases_enabled=false');assert.equal((await service.products(b)).products[0].purchasable,false)
    assert.equal((await service.entitlements(a)).entitlements[0].status,'active')
    assert.equal((await fetch(origin+'/billing/')).status,200);assert.equal((await fetch(origin+'/billing/assets/not-allowed.txt')).status,404)
  })
  if(process.env.EXE_PAYMENT_BROWSER==='1')await t.test('actual compiled mobile/desktop checkout, pending and paid UI via signed mock',async()=>{
    // Reuse the paid A account: verifies restoration without a third provider checkout.
    await browserCheck('owned');assert.equal(creates,2)
  })
})
