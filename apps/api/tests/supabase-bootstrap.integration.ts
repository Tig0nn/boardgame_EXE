import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {Client,Pool} from 'pg'
import {loadBillingMigration,runBillingMigration,migrationHash} from '../src/billing/migration-runner.ts'
import {billingCatalog} from '../src/billing/migration-catalog.ts'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {initializePilotConnection} from '../src/billing/pilot-runtime.ts'
import {synthetic} from './payos-fixtures.ts'

test('real PostgreSQL with Supabase-shaped bootstrap: migrate, verify, refuse drift and preserve sales OFF',async t=>{
  assert.equal(process.env.NODE_ENV,'test');assert.equal(process.env.EXE_ENV,'local-billing-test')
  const raw=process.env.EXE_SUPABASE_BOOTSTRAP_TEST_URL!;const u=new URL(raw)
  assert.equal(u.hostname,'127.0.0.1');assert.equal(u.username,'supabase_admin');assert.equal(u.pathname,'/postgres');assert.equal(u.password,'')
  const admin=new Pool({connectionString:raw}),name='exe_pilot_bootstrap_'+randomUUID().replaceAll('-','')
  let fullCleanupRegistered=false
  t.after(async()=>{if(!fullCleanupRegistered)await admin.end()})
  const boot=(await admin.query('SELECT oid::int,rolname,rolsuper FROM pg_roles WHERE oid=10')).rows[0]
  assert.deepEqual(boot,{oid:10,rolname:'supabase_admin',rolsuper:true})
  const roles=await admin.query("SELECT rolname FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','supabase_auth_admin') OR rolname LIKE 'exe_billing_%'")
  assert.equal(roles.rowCount,0,'dedicated fresh cluster required')
  await admin.query('CREATE ROLE postgres LOGIN CREATEROLE CREATEDB INHERIT BYPASSRLS;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE supabase_auth_admin')
  const {oid:creatorOid,...creatorAttributes}=(await admin.query("SELECT oid::int,rolsuper,rolinherit,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname='postgres'")).rows[0]
  // Only bootstrap OID 10 is a fixed identity. User-assigned OIDs vary across
  // fresh clusters (local: 16384; CI: 16388) and are not part of the mapping.
  assert.ok(creatorOid>=16384)
  assert.deepEqual(creatorAttributes,{rolsuper:false,rolinherit:true,rolcreaterole:true,rolbypassrls:true})
  await admin.query('CREATE DATABASE "'+name+'" OWNER postgres TEMPLATE template0')
  const address=(role:string)=>{const x=new URL(raw);x.pathname='/'+name;x.username=role;return x.href}
  const root=new Client({connectionString:address('supabase_admin')}),db=new Client({connectionString:address('postgres')});await root.connect();await db.connect()
  const cleanup:Array<()=>Promise<unknown>>=[]
  t.after(async()=>{for(const close of cleanup.reverse())await close();await db.end();await root.end();await admin.query('DROP DATABASE "'+name+'"');await admin.query('DROP ROLE IF EXISTS exe_billing_api_login,exe_billing_fulfillment_login,exe_billing_api,exe_billing_fulfillment');await admin.query('DROP ROLE postgres,anon,authenticated,supabase_auth_admin');await admin.end()})
  fullCleanupRegistered=true
  await root.query('CREATE SCHEMA auth AUTHORIZATION supabase_admin;GRANT USAGE,CREATE ON SCHEMA auth TO supabase_auth_admin;CREATE TABLE auth.users(id uuid PRIMARY KEY);ALTER TABLE auth.users OWNER TO supabase_auth_admin;ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;GRANT USAGE ON SCHEMA auth TO postgres;GRANT SELECT,REFERENCES ON auth.users TO postgres')
  const artifact=await loadBillingMigration(resolve(import.meta.dirname,'../drizzle-proposals/pilot')),source='a'.repeat(40),opts={projectRef:'whafkpoyjevhicmsfwtr',connectionUrl:address('postgres'),localTest:true,sourceCommit:source}
  const dir=await mkdtemp(join(tmpdir(),'exe-bootstrap-')),approval=join(dir,'approval.json')
  await t.test('real creator memberships have bootstrap grantor supabase_admin, and the full catalog verifies',async()=>{
    const before=await runBillingMigration(db,artifact,opts)
    await writeFile(approval,JSON.stringify({format:'EXE_INDEPENDENT_INTERNAL_PILOT_APPROVAL_V1',action:'apply-empty-independent-billing-pilot',projectRef:opts.projectRef,sqlHash:migrationHash,sourceCommit:source,issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),synthetic:true,preflightSha256:'preflightSha256'in before?before.preflightSha256:'',maxBuyers:2,maxCheckoutAttempts:2,amountVnd:29000,acceptNoVerifiedDisasterRecovery:true,requireEmptyBillingRealm:true,v5Status:'CHECKPOINT_BLOCKED'}))
    assert.equal((await runBillingMigration(db,artifact,{...opts,action:'apply',independentApprovalPath:approval})).status,'APPLIED')
    const actual=await billingCatalog(db),creator=actual.memberships.filter(m=>m.member==='postgres')
    assert.equal(creator.length,4);assert.ok(creator.every(m=>m.grantor==='supabase_admin'&&m.admin_option&&!m.inherit_option&&!m.set_option))
    assert.ok(actual.memberships.filter(m=>m.member!=='postgres').every(m=>m.grantor==='postgres'))
    assert.equal((await runBillingMigration(db,artifact,opts)).status,'VERIFIED')
    assert.equal((await runBillingMigration(db,artifact,{...opts,action:'apply',independentApprovalPath:approval})).status,'NOOP')
    assert.equal((await db.query('SELECT count(*)::int n FROM billing_pilot.migration_journal')).rows[0].n,2)
    assert.equal((await db.query('SELECT purchases_enabled FROM billing_pilot.settings')).rows[0].purchases_enabled,false)
    for(const table of ['buyers','orders','inbox','receipts','entitlements'])assert.equal((await db.query('SELECT count(*)::int n FROM billing_pilot.'+table)).rows[0].n,0)
  })
  await t.test('changing an actual automatic membership option is still refused',async()=>{
    await root.query('GRANT exe_billing_api TO postgres WITH ADMIN TRUE, INHERIT TRUE, SET FALSE GRANTED BY supabase_admin')
    await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/)
    await root.query('GRANT exe_billing_api TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE GRANTED BY supabase_admin')
    assert.equal((await runBillingMigration(db,artifact,opts)).status,'VERIFIED')
  })
  await t.test('a changed grantor on an ordinary login membership remains drift with identical options',async()=>{
    await root.query('REVOKE exe_billing_api FROM exe_billing_api_login GRANTED BY postgres;GRANT exe_billing_api TO exe_billing_api_login WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY supabase_admin')
    await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/)
    await root.query('REVOKE exe_billing_api FROM exe_billing_api_login GRANTED BY supabase_admin')
    await db.query('GRANT exe_billing_api TO exe_billing_api_login')
    assert.equal((await runBillingMigration(db,artifact,opts)).status,'VERIFIED')
  })
  await t.test('extra/missing actual roles fail and restoring the exact reviewed membership semantics recovers',async()=>{
    await db.query('CREATE ROLE exe_billing_extra NOLOGIN')
    await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/);await db.query('DROP ROLE exe_billing_extra')
    await db.query('DROP ROLE exe_billing_api_login');await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/)
    await db.query('CREATE ROLE exe_billing_api_login LOGIN PASSWORD NULL NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;GRANT exe_billing_api TO exe_billing_api_login')
    assert.equal((await runBillingMigration(db,artifact,opts)).status,'VERIFIED')
  })
  await t.test('RLS, ACL and journal guards remain exact on the database',async()=>{
    await db.query('ALTER TABLE billing_pilot.orders DISABLE ROW LEVEL SECURITY');await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/);await db.query('ALTER TABLE billing_pilot.orders ENABLE ROW LEVEL SECURITY')
    await db.query('GRANT UPDATE(status) ON billing_pilot.orders TO exe_billing_api');await assert.rejects(()=>runBillingMigration(db,artifact,opts),/CATALOG_DRIFT/);await db.query('REVOKE UPDATE(status) ON billing_pilot.orders FROM exe_billing_api')
    await db.query("UPDATE billing_pilot.migration_journal SET source_sha256=repeat('0',64) WHERE id='billing-pilot-0001'")
    await assert.rejects(()=>runBillingMigration(db,artifact,opts),/JOURNAL_DRIFT/)
    await db.query('UPDATE billing_pilot.migration_journal SET source_sha256=$1 WHERE id=$2',[artifact.journal[1].hash,artifact.journal[1].id])
    assert.equal((await runBillingMigration(db,artifact,opts)).status,'VERIFIED')
  })
  await t.test('each purchase switch independently prevents provider IO and Premium grant',async()=>{
    const a=randomUUID();await root.query('INSERT INTO auth.users VALUES($1)',[a]);await db.query('INSERT INTO billing_pilot.buyers VALUES(1,$1)',[a])
    const cfg=readPilotConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',EXE_PILOT_PROJECT_REF:opts.projectRef,EXE_PILOT_CHANNEL:'bootstrap-fixture',EXE_PILOT_EPOCH:'202612020001',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test',EXE_PILOT_PURCHASES:'1'})!
    await db.query('UPDATE billing_pilot.settings SET channel=$1,epoch=$2',[cfg.channel,cfg.epoch])
    const reader=new Pool({connectionString:address('exe_billing_api_login'),onConnect:c=>initializePilotConnection(c,'api')}),writer=new Pool({connectionString:address('exe_billing_fulfillment_login'),onConnect:c=>initializePilotConnection(c,'fulfillment')})
    cleanup.push(async()=>{await reader.end();await writer.end()})
    let calls=0;const provider=PilotPayOSProvider.mock(cfg,synthetic,async()=>{calls++;throw Error('Provider must not be called')})
    await assert.rejects(()=>new PilotBilling(reader,writer,cfg,provider).create(a,randomUUID()),{code:'PURCHASES_PAUSED'})
    await db.query('UPDATE billing_pilot.settings SET purchases_enabled=true')
    await assert.rejects(()=>new PilotBilling(reader,writer,{...cfg,allowPurchases:false},provider).create(a,randomUUID()),{code:'PURCHASES_PAUSED'})
    await db.query('UPDATE billing_pilot.settings SET purchases_enabled=false')
    assert.equal(calls,0);assert.equal((await db.query('SELECT attempts_used FROM billing_pilot.settings')).rows[0].attempts_used,0)
    for(const table of ['orders','receipts','entitlements'])assert.equal((await db.query('SELECT count(*)::int n FROM billing_pilot.'+table)).rows[0].n,0)
  })
})
