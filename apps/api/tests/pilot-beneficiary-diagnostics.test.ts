import test from 'node:test'
import assert from 'node:assert/strict'
import {Writable} from 'node:stream'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {PilotPayOSProvider} from '../src/billing/pilot-provider.ts'
import {PilotWebhookRejection} from '../src/billing/pilot-webhook-diagnostics.ts'
import {parseRecipientBindings} from '../src/billing/pilot-recipient.ts'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {buildPilotApp} from '../src/billing/pilot-app.ts'
import {synthetic,signer,webhook} from './payos-fixtures.ts'

// Exact public order identifiers scope diagnostics only; bank values are synthetic.
const orderCode=202612020107431,linkId='40bea3189f4c448e951e4e42bdb4ad0b'
const cfg=readPilotConfig({EXE_PILOT_MODE:'mock',NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'EXE_Premium_Lifetime',EXE_PILOT_EPOCH:'20261202010743',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test'})!
const primary='123456789',va='SYNTHETICVA01',credentials={...synthetic,accountNumber:primary,bin:'970422'}
const makeProvider=(code=orderCode,link=linkId,channel=cfg.channel)=>{
 const config={...cfg,channel}
 const binding=parseRecipientBindings([{projectRef:cfg.projectRef,channel,orderCode:code,linkId:link,primaryAccountNumber:primary,virtualAccountNumber:va,bin:'970422',amountVnd:29000,currency:'VND',evidence:{source:'owner_risk_accepted',mappingStatus:'OWNER_RISK_ACCEPTED',sha256:'a'.repeat(64),reference:'synthetic-only',reviewedAt:'2026-11-29T00:00:00Z',ownerApprovalReference:'synthetic-only'}}],config,credentials)
 return PilotPayOSProvider.mock(config,credentials,async()=>{throw Error('No provider network permitted')},binding)
}
const event=async(accountNumber:string,virtualAccountNumber:string|null|undefined,patch:Record<string,unknown>={})=>{
 const e=webhook(orderCode,{accountNumber,virtualAccountNumber,paymentLinkId:linkId,...patch})
 if(virtualAccountNumber===undefined)delete (e.data as Record<string,unknown>).virtualAccountNumber
 const signature=(await signer.crypto.createSignatureFromObj(e.data,synthetic.checksumKey))!
 return {...e,signature}
}
async function diagnosis(account:string,virtual:string|null|undefined){
 let result:unknown
 const body=await event(account,virtual)
 await assert.rejects(()=>makeProvider().verifyWebhook(body),(e:unknown)=>{
  assert.ok(e instanceof PilotWebhookRejection);assert.equal(e.diagnostic.rejectionCode,'RECIPIENT_MISMATCH')
  result=e.diagnostic.beneficiary;return true
 })
 return result as Record<string,boolean>
}

test('primary-only rejection still describes missing/null/conflicting VA using booleans only',async()=>{
 for(const value of [undefined,null,'OTHER_VA']){
  const d=await diagnosis(primary,value)
  assert.ok(d);assert.ok(Object.values(d).every(v=>typeof v==='boolean'))
  assert.equal(d.accountNumberMatchesPrimary,true);assert.equal(d.accountNumberMatchesApprovedVa,false)
  assert.equal(d.virtualAccountNumberMatchesApprovedVa,false)
  assert.equal(d.virtualAccountNumberIsMissing,value===undefined)
  assert.equal(d.virtualAccountNumberIsNull,value===null)
  assert.equal(d.virtualAccountNumberIsEmpty,value==='')
  assert.equal(d.virtualAccountNumberIsNonempty,typeof value==='string'&&value!=='')
  assert.equal(d.rejectedPrimaryWithoutApprovedVa,true)
  assert.equal(d.rejectedApprovedVaWithConflictingVa,false);assert.equal(d.rejectedUnrecognizedAccount,false)
 }
})

test('exact VA with conflicting optional VA and unrecognized account are distinguished without accepting either',async()=>{
 const conflict=await diagnosis(va,'OTHER_VA')
 assert.equal(conflict.accountNumberMatchesApprovedVa,true);assert.equal(conflict.rejectedApprovedVaWithConflictingVa,true)
 const unknown=await diagnosis('OTHER_ACCOUNT',va)
 assert.equal(unknown.accountNumberMatchesPrimary,false);assert.equal(unknown.accountNumberMatchesApprovedVa,false)
 assert.equal(unknown.virtualAccountNumberMatchesApprovedVa,true);assert.equal(unknown.rejectedUnrecognizedAccount,true)
})

test('existing bound VA acceptance remains valid',async()=>{
 for(const [account,virtual] of [[primary,va],[va,va],[va,''],[va,null],[va,undefined]] as const){
  assert.equal((await makeProvider().verifyWebhook(await event(account,virtual))).currencyEvidence,'signed_webhook')
 }
})

test('only the approved paid order accepts signed exact primary with explicitly empty VA',async()=>{
 const proof=await makeProvider().verifyWebhook(await event(primary,''))
 assert.equal(proof.currencyEvidence,'signed_webhook');assert.equal(proof.orderCode,orderCode);assert.equal(proof.linkId,linkId)
 for(const patch of [{amount:1},{currency:'USD'},{bin:'970415'},{accountNumber:'OTHER_ACCOUNT'},{virtualAccountNumber:' '},{virtualAccountNumber:'OTHER_VA'}]){
  const body=await event(primary,'',patch)
  await assert.rejects(()=>makeProvider().verifyWebhook(body),{code:'INVALID_PROVIDER_PROOF'})
 }
 const wrongEpoch={...cfg,epoch:cfg.epoch+1}
 const bindings=parseRecipientBindings([{projectRef:cfg.projectRef,channel:cfg.channel,orderCode,linkId,primaryAccountNumber:primary,virtualAccountNumber:va,bin:'970422',amountVnd:29000,currency:'VND',evidence:{source:'owner_risk_accepted',mappingStatus:'OWNER_RISK_ACCEPTED',sha256:'a'.repeat(64),reference:'synthetic-only',reviewedAt:'2026-11-29T00:00:00Z',ownerApprovalReference:'synthetic-only'}}],wrongEpoch,credentials)
 const provider=PilotPayOSProvider.mock(wrongEpoch,credentials,async()=>{throw Error('No network')},bindings)
 const body=await event(primary,'')
 await assert.rejects(()=>provider.verifyWebhook(body),{code:'INVALID_PROVIDER_PROOF'})
})

test('no beneficiary flags before valid signature, schema and exact binding',async()=>{
 const valid=await event(primary,'')
 for(const body of [{...valid,signature:'0'.repeat(64)},await event(primary,'',{currency:'USD'}),await event(primary,'',{paymentLinkId:'wrong-link'}),await event(primary,'',{orderCode:orderCode+1})]){
  await assert.rejects(()=>makeProvider().verifyWebhook(body),(e:unknown)=>{
   assert.ok(e instanceof PilotWebhookRejection);assert.equal(e.diagnostic.beneficiary,undefined);return true
  })
 }
})

test('diagnostic booleans are not emitted for another order, link or channel even with valid signed binding',async()=>{
 for(const [code,link,channel] of [[orderCode+1,'other-link',cfg.channel],[orderCode,'other-link',cfg.channel],[orderCode,linkId,'other-channel']] as const){
  const p=makeProvider(code,link,channel)
  const body=await event(primary,'',{orderCode:code,paymentLinkId:link})
  await assert.rejects(()=>p.verifyWebhook(body),(e:unknown)=>{
   assert.ok(e instanceof PilotWebhookRejection);assert.equal(e.diagnostic.rejectionCode,'RECIPIENT_MISMATCH');assert.equal(e.diagnostic.beneficiary,undefined);return true
  })
 }
})

test('HTTP diagnostic contains exactly allowlisted boolean keys and no raw account, signature or digest',async()=>{
 const messages:string[]=[]
 const app=buildPilotApp(new PilotBilling({} as never,{} as never,cfg,makeProvider()),cfg,undefined,{level:'info',stream:new Writable({write(chunk,_encoding,done){messages.push(String(chunk));done()}})})
 try{
  const body=await event(primary,null)
  const response=await app.inject({method:'POST',url:'/v1/billing/webhooks/payos',payload:body})
  assert.equal(response.statusCode,400);assert.equal(response.json().error.code,'INVALID_PROVIDER_PROOF')
  const logs=messages.flatMap(s=>s.trim().split('\n')).map(s=>JSON.parse(s))
  const d=logs.find(l=>l.event==='billing_webhook_rejected').beneficiary
  assert.deepEqual(Object.keys(d).sort(),['accountNumberMatchesPrimary','accountNumberMatchesApprovedVa','virtualAccountNumberMatchesApprovedVa','virtualAccountNumberIsMissing','virtualAccountNumberIsNull','virtualAccountNumberIsEmpty','virtualAccountNumberIsNonempty','rejectedPrimaryWithoutApprovedVa','rejectedApprovedVaWithConflictingVa','rejectedUnrecognizedAccount'].sort())
  assert.ok(Object.values(d).every(v=>typeof v==='boolean'))
  for(const secret of [primary,va,synthetic.checksumKey,body.signature])assert.ok(!messages.join('').includes(secret))
  assert.ok(!JSON.stringify(d).match(/[a-f0-9]{64}/))
 }finally{await app.close()}
})
