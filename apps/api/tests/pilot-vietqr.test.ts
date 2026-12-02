import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {parseRecipientBindings,loadRecipientBindings} from '../src/billing/pilot-recipient.ts'
import {synthetic,checkout,payment,response,webhook} from './payos-fixtures.ts'

const cfg=readPilotConfig({EXE_PILOT_MODE:'mock',NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'pilot-fixture',EXE_PILOT_EPOCH:'202611290001',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test'})!
const credentials={...synthetic,accountNumber:'123456789',bin:'970422'}
const order={id:'synthetic-order-A',orderCode:12345671,sku:'exe_premium_lifetime',amountVnd:29000,currency:'VND'}
const va='SYNTHETICVA01'
const binding=()=>({projectRef:cfg.projectRef,channel:cfg.channel,orderCode:order.orderCode,linkId:'link-'+order.orderCode,primaryAccountNumber:credentials.accountNumber,virtualAccountNumber:va,bin:'970422',amountVnd:29000,currency:'VND',evidence:{source:'payos_support_confirmation',mappingStatus:'MAPPING_VERIFIED',sha256:'a'.repeat(64),reference:'synthetic-ticket-only',reviewedAt:'2026-11-29T00:00:00Z',ownerApprovalReference:'synthetic-approval-only'}})
const bindings=()=>parseRecipientBindings([binding()],cfg,credentials)
const signedCheckout=(patch:Record<string,unknown>={})=>checkout(order.orderCode,{accountNumber:va,bin:'970422',...patch})
const provider=(patch:Record<string,unknown>={},approved=true)=>PilotPayOSProvider.mock(cfg,credentials,async()=>response(signedCheckout(patch)),approved?bindings():[])
const event=(patch:Record<string,unknown>={})=>webhook(order.orderCode,{accountNumber:credentials.accountNumber,virtualAccountNumber:va,...patch})

test('a valid per-order VA is accepted only with the exact approved binding and signed checkout',async()=>{
 await assert.rejects(()=>provider({},false).createCheckout(order))
 const p=await provider().createCheckout(order)
 assert.equal(p.currencyEvidence,'signed_checkout');assert.equal(p.linkId,binding().linkId)
})
test('VA prefix/shape is never proof: wrong VA, order, link, amount, currency and BIN are refused',async()=>{
 for(const patch of [{accountNumber:va+'X'},{accountNumber:'OTHERVA01'},{orderCode:order.orderCode+1},{paymentLinkId:'another-link',checkoutUrl:'https://pay.payos.vn/web/another-link'},{amount:1},{currency:'USD'},{bin:'970415'}])await assert.rejects(()=>provider(patch).createCheckout(order))
})
test('an unbound VA cannot be accepted through optional virtualAccountNumber on a primary-account response',async()=>{
 await assert.rejects(()=>provider({accountNumber:credentials.accountNumber,virtualAccountNumber:va},false).createCheckout(order))
 assert.equal((await provider({accountNumber:credentials.accountNumber,virtualAccountNumber:va}).createCheckout(order)).linkId,binding().linkId)
})
test('binding file rejects wrong project/channel/primary account/BIN, fake evidence and duplicates',()=>{
 for(const patch of [{projectRef:'wrong'},{channel:'other'},{primaryAccountNumber:'987654321'},{bin:'970415'},{currency:'USD'},{amountVnd:1},{virtualAccountNumber:'BAD VA'},{evidence:{...binding().evidence,sha256:'not-a-digest'}},{evidence:{...binding().evidence,source:'public_checkout'}}])assert.throws(()=>parseRecipientBindings([{...binding(),...patch}],cfg,credentials))
 assert.throws(()=>parseRecipientBindings([binding(),binding()],cfg,credentials))
 assert.throws(()=>parseRecipientBindings([binding(),{...binding(),orderCode:2}],cfg,credentials))
 assert.throws(()=>parseRecipientBindings([binding(),{...binding(),linkId:'different'}],cfg,credentials))
})
test('signed webhook accepts documented primary+VA or exact VA account, never another order VA',async()=>{
 const p=provider()
 assert.equal((await p.verifyWebhook(event())).currencyEvidence,'signed_webhook')
 assert.equal((await p.verifyWebhook(event({accountNumber:va,virtualAccountNumber:''}))).linkId,binding().linkId)
 for(const patch of [{virtualAccountNumber:va+'X'},{virtualAccountNumber:''},{accountNumber:'OTHERPRIMARY'},{orderCode:order.orderCode+1},{paymentLinkId:'another-link'},{amount:1},{currency:'USD'},{bin:'970415'}])await assert.rejects(()=>p.verifyWebhook(event(patch)))
 await assert.rejects(()=>p.verifyWebhook({...event(),signature:'0'.repeat(64)}))
 await assert.rejects(()=>provider({},false).verifyWebhook(event()))
})
test('legacy primary-account flow remains valid without a VA claim',async()=>{
 const p=PilotPayOSProvider.mock(cfg,credentials,async()=>response(checkout(order.orderCode,{accountNumber:credentials.accountNumber,bin:credentials.bin})))
 assert.equal((await p.createCheckout(order)).currencyEvidence,'signed_checkout')
 assert.equal((await p.verifyWebhook(event({virtualAccountNumber:''}))).currencyEvidence,'signed_webhook')
})
test('GET/manual binding cannot manufacture signed_checkout provenance for a recovered order',async()=>{
 const p=PilotPayOSProvider.mock(cfg,credentials,async()=>response(payment(order.orderCode,{transactions:[{reference:'synthetic-reference',amount:29000,accountNumber:va}]})),bindings())
 const recovered=await p.getPayment({...order,linkId:binding().linkId})
 assert.equal(recovered.settled,false);assert.equal(recovered.reason,'currency_unproven');assert.equal(recovered.proof,undefined)
 assert.equal((await p.getPayment({...order,linkId:binding().linkId,currencyEvidence:'signed_checkout'})).settled,true)
})
test('a signed GET settlement with another order VA never grants rights',async()=>{
 const p=PilotPayOSProvider.mock(cfg,credentials,async()=>response(payment(order.orderCode,{transactions:[{reference:'synthetic',amount:29000,accountNumber:va+'X'}]})),bindings())
 assert.equal((await p.getPayment({...order,linkId:binding().linkId,currencyEvidence:'signed_checkout'})).settled,false)
})
test('file binding requires both path and matching independent checksum; no config defaults to no VA bindings',async()=>{
 assert.deepEqual(loadRecipientBindings({},cfg,credentials),[])
 const dir=await mkdtemp(join(tmpdir(),'exe-va-synthetic-'));const file=join(dir,'binding.json'),text=JSON.stringify([binding()]);await writeFile(file,text)
 try{
  const env={EXE_PILOT_RECIPIENT_BINDINGS_FILE:file,EXE_PILOT_RECIPIENT_BINDINGS_SHA256:createHash('sha256').update(text).digest('hex')}
  assert.equal(loadRecipientBindings(env,cfg,credentials).length,1)
  for(const patch of [{EXE_PILOT_RECIPIENT_BINDINGS_SHA256:undefined},{EXE_PILOT_RECIPIENT_BINDINGS_FILE:undefined},{EXE_PILOT_RECIPIENT_BINDINGS_SHA256:'0'.repeat(64)}])assert.throws(()=>loadRecipientBindings({...env,...patch},cfg,credentials))
 }finally{await rm(dir,{recursive:true})}
})

test('owner risk acceptance remains explicit and cannot be mislabeled as independently verified mapping',async()=>{
 const risk={...binding(),evidence:{...binding().evidence,source:'owner_risk_accepted',mappingStatus:'OWNER_RISK_ACCEPTED'}}
 const approved=parseRecipientBindings([risk],cfg,credentials)
 assert.equal(approved[0].evidence.mappingStatus,'OWNER_RISK_ACCEPTED')
 assert.throws(()=>parseRecipientBindings([{...risk,evidence:{...risk.evidence,mappingStatus:'MAPPING_VERIFIED'}}],cfg,credentials))
 assert.throws(()=>parseRecipientBindings([{...binding(),evidence:{...binding().evidence,mappingStatus:'OWNER_RISK_ACCEPTED'}}],cfg,credentials))
 const p=PilotPayOSProvider.mock(cfg,credentials,async()=>response(signedCheckout()),approved)
 assert.equal((await p.createCheckout(order)).linkId,binding().linkId)
 await assert.rejects(()=>p.verifyWebhook(event({virtualAccountNumber:va+'X'})))
})
