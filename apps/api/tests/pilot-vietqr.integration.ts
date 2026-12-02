import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {Pool} from 'pg'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {parseRecipientBindings} from '../src/billing/pilot-recipient.ts'
import {initializePilotConnection} from '../src/billing/pilot-runtime.ts'
import {checkout,payment,response,synthetic,webhook,signer} from './payos-fixtures.ts'

test('synthetic existing VA checkout recovery: no second POST; signed webhook alone fulfills with purchases OFF',async t=>{
  assert.equal(process.env.NODE_ENV,'test');assert.equal(process.env.EXE_ENV,'local-billing-test')
  const raw=process.env.EXE_PILOT_TEST_DATABASE_URL!
  assert.equal(new URL(raw).hostname,'127.0.0.1');assert.equal(new URL(raw).pathname,'/postgres')
  const admin=new Pool({connectionString:raw}),name='exe_va_'+randomUUID().replaceAll('-','')
  assert.equal((await admin.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'exe_billing_%'")).rows[0].n,0,'fresh billing role namespace required')
  await admin.query('CREATE DATABASE "'+name+'" TEMPLATE template0')
  const url=new URL(raw);url.pathname='/'+name
  const db=new Pool({connectionString:url.href})
  const reader=new Pool({connectionString:url.href,onConnect:c=>initializePilotConnection(c,'api')})
  const writer=new Pool({connectionString:url.href,onConnect:c=>initializePilotConnection(c,'fulfillment')})
  t.after(async()=>{
    await reader.end();await writer.end();await db.end()
    await admin.query('DROP DATABASE "'+name+'"')
    await admin.query('DROP ROLE IF EXISTS exe_billing_api_login,exe_billing_fulfillment_login,exe_billing_api,exe_billing_fulfillment')
    await admin.end()
  })
  await db.query('CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY)')
  for(const file of ['0000_billing_pilot.PROPOSED.sql','0001_order_outcomes.PROPOSED.sql'])await db.query(await readFile(new URL('../drizzle-proposals/pilot/'+file,import.meta.url),'utf8'))
  // Public identifiers reproduce the exact approved exception; all users,
  // credentials, bank values, provider responses and database rows are synthetic.
  const cfg=readPilotConfig({NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'EXE_Premium_Lifetime',EXE_PILOT_EPOCH:'20261202010743',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test',EXE_PILOT_PURCHASES:'1',EXE_PILOT_CHECKOUT_POLICY:'independent_internal',EXE_PILOT_INDEPENDENT_APPROVAL:'owner-approved-two-buyer-independent-pilot'})!
  const a=randomUUID(),b=randomUUID(),key=randomUUID(),code=cfg.epoch*10+1,linkId='40bea3189f4c448e951e4e42bdb4ad0b',va='SYNTHETICVA01'
  const credentials={...synthetic,accountNumber:'123456789',bin:'970422'}
  await db.query('INSERT INTO auth.users VALUES($1),($2)',[a,b])
  await db.query('INSERT INTO billing_pilot.buyers(slot,user_id) VALUES(1,$1)',[a])
  await db.query('UPDATE billing_pilot.settings SET channel=$1,epoch=$2,purchases_enabled=true',[cfg.channel,cfg.epoch])
  let posts=0,gets=0
  const transport:typeof fetch=async(_input,init)=>{
    if(init?.method==='POST'){posts++;return response(checkout(code,{paymentLinkId:linkId,checkoutUrl:'https://pay.payos.vn/web/'+linkId,accountNumber:va,bin:'970422'}))}
    gets++;return response(payment(code,{id:linkId,transactions:[{reference:'synthetic-va-payment',amount:29000,accountNumber:va}]}))
  }
  const oldService=new PilotBilling(reader,writer,cfg,PilotPayOSProvider.mock(cfg,credentials,transport))
  const created=await oldService.create(a,key),id=created.order!.id
  assert.equal(created.order!.status,'creating');assert.equal(posts,1)
  await db.query('UPDATE billing_pilot.settings SET purchases_enabled=false')
  const bindings=parseRecipientBindings([{projectRef:cfg.projectRef,channel:cfg.channel,orderCode:code,linkId,primaryAccountNumber:credentials.accountNumber,virtualAccountNumber:va,bin:'970422',amountVnd:29000,currency:'VND',evidence:{source:'owner_risk_accepted',mappingStatus:'OWNER_RISK_ACCEPTED',sha256:'a'.repeat(64),reference:'synthetic-page-digest-only',reviewedAt:'2026-11-29T00:00:00Z',ownerApprovalReference:'synthetic-approval-only'}}],cfg,credentials)
  const service=new PilotBilling(reader,writer,cfg,PilotPayOSProvider.mock(cfg,credentials,transport,bindings))
  const ledger=async()=> (await db.query('SELECT (SELECT count(*)::int FROM billing_pilot.orders) orders,(SELECT count(*)::int FROM billing_pilot.inbox) inbox,(SELECT count(*)::int FROM billing_pilot.receipts) receipts,(SELECT count(*)::int FROM billing_pilot.entitlements) entitlements,attempts_used,purchases_enabled FROM billing_pilot.settings')).rows[0]
  await t.test('metadata-only recovery keeps false currency provenance, attempts and all ledger facts',async()=>{
    await db.query('BEGIN')
    try{
      await db.query('SELECT id FROM billing_pilot.settings FOR UPDATE')
      assert.deepEqual(await ledger(),{orders:1,inbox:0,receipts:0,entitlements:0,attempts_used:1,purchases_enabled:false})
      const changed=await db.query("UPDATE billing_pilot.orders SET link_id=$2,checkout_url=$3,status='pending' WHERE id=$1 AND user_id=$4 AND order_code=$5 AND channel=$6 AND status='creating' AND link_id IS NULL AND checkout_url IS NULL AND NOT currency_verified AND fulfilled_at IS NULL AND receipt_key IS NULL RETURNING *",[id,linkId,'https://pay.payos.vn/web/'+linkId,a,code,cfg.channel])
      assert.equal(changed.rowCount,1);assert.equal(changed.rows[0].currency_verified,false)
      await db.query('COMMIT')
    }catch(e){await db.query('ROLLBACK');throw e}
    assert.ok((await service.order(a,id)).order.checkoutUrl)
    assert.equal((await service.create(a,key)).order!.id,id);assert.equal(posts,1)
    await assert.rejects(()=>service.create(a,randomUUID()),{code:'BILLING_ORDER_PENDING'})
    await assert.rejects(()=>service.order(b,id),{code:'ORDER_NOT_FOUND'})
    assert.equal((await service.products(b)).products[0].purchasable,false)
  })
  await t.test('even signed PAID GET cannot grant from recovered unsigned currency provenance',async()=>{
    assert.equal((await service.reconcile(a,id)).order.status,'pending');assert.equal(gets,1)
    assert.deepEqual(await ledger(),{orders:1,inbox:0,receipts:0,entitlements:0,attempts_used:1,purchases_enabled:false})
  })
  const event=(patch:Record<string,unknown>={})=>webhook(code,{paymentLinkId:linkId,accountNumber:va,virtualAccountNumber:va,reference:'synthetic-va-payment',...patch})
  await t.test('wrong VA/order/link/amount/currency/BIN or signature cannot persist any settlement',async()=>{
    for(const patch of [{accountNumber:va+'X'},{virtualAccountNumber:va+'X'},{orderCode:code+1},{paymentLinkId:'other-link'},{amount:1},{currency:'USD'},{bin:'970415'}])await assert.rejects(()=>service.webhook(event(patch)),{code:'INVALID_PROVIDER_PROOF'})
    await assert.rejects(()=>service.webhook({...event(),signature:'0'.repeat(64)}),{code:'INVALID_PROVIDER_PROOF'})
    assert.equal((await ledger()).inbox,0)
  })
  await t.test('signed primary plus empty VA and duplicate VA deliveries grant atomically once; A/B remain isolated',async()=>{
    // SDK canonicalizes empty optional strings and null identically. Both
    // deliveries still require the exact bound account and original signature.
    const nullOptional=event({virtualAccountNumber:null})
    nullOptional.signature=(await signer.crypto.createSignatureFromObj(nullOptional.data,synthetic.checksumKey))!
    const primaryEmpty=event({accountNumber:credentials.accountNumber,virtualAccountNumber:''})
    primaryEmpty.signature=(await signer.crypto.createSignatureFromObj(primaryEmpty.data,synthetic.checksumKey))!
    // The genuine callback representation must fulfill on its own before
    // duplicate deliveries exercise idempotency across optional VA variants.
    await service.webhook(primaryEmpty)
    assert.deepEqual(await ledger(),{orders:1,inbox:1,receipts:1,entitlements:1,attempts_used:1,purchases_enabled:false})
    await Promise.all([service.webhook(primaryEmpty),service.webhook(event()),service.webhook(nullOptional)])
    assert.deepEqual(await ledger(),{orders:1,inbox:1,receipts:1,entitlements:1,attempts_used:1,purchases_enabled:false})
    assert.equal((await service.order(a,id)).order.status,'paid')
    assert.equal((await service.entitlements(a)).entitlements[0].status,'active')
    assert.deepEqual((await service.entitlements(b)).entitlements,[])
    await assert.rejects(()=>service.order(b,id),{code:'ORDER_NOT_FOUND'})
    assert.equal(posts,1,'no recovery path calls create again')
  })
})
