import test from 'node:test'
import assert from 'node:assert/strict'
import {Writable} from 'node:stream'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {PilotPayOSProvider,PilotRegistrationProbe} from '../src/billing/pilot-provider.ts'
import {PilotWebhookRejection} from '../src/billing/pilot-webhook-diagnostics.ts'
import {parseRecipientBindings} from '../src/billing/pilot-recipient.ts'
import {PilotBilling} from '../src/billing/pilot-service.ts'
import {buildPilotApp} from '../src/billing/pilot-app.ts'
import {synthetic,signer,webhook} from './payos-fixtures.ts'

const cfg=readPilotConfig({EXE_PILOT_MODE:'mock',NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'pilot-fixture',EXE_PILOT_EPOCH:'1234567',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test'})!
const credentials={...synthetic,accountNumber:'123456789',bin:'970422'},code=12345671,va='SYNTHETICVA01'
const bindings=parseRecipientBindings([{projectRef:cfg.projectRef,channel:cfg.channel,orderCode:code,linkId:'link-'+code,primaryAccountNumber:credentials.accountNumber,virtualAccountNumber:va,bin:'970422',amountVnd:29000,currency:'VND',evidence:{source:'owner_risk_accepted',mappingStatus:'OWNER_RISK_ACCEPTED',sha256:'a'.repeat(64),reference:'synthetic-only',reviewedAt:'2026-11-29T00:00:00Z',ownerApprovalReference:'synthetic-only'}}],cfg,credentials)
const provider=()=>PilotPayOSProvider.mock(cfg,credentials,async()=>{throw Error('No provider network permitted')},bindings)
const event=async(patch:Record<string,unknown>={})=>{
 const e=webhook(code,{accountNumber:va,virtualAccountNumber:'',...patch})
 const signature=await signer.crypto.createSignatureFromObj(e.data,synthetic.checksumKey)
 assert.equal(typeof signature,'string')
 return {...e,signature:signature!}
}
async function rejected(body:unknown,rejectionCode:string,stage?:string){
 await assert.rejects(()=>provider().verifyWebhook(body),(e:unknown)=>{
  assert.ok(e instanceof PilotWebhookRejection)
  assert.equal(e.diagnostic.rejectionCode,rejectionCode)
  if(stage)assert.equal(e.diagnostic.stage,stage)
  assert.equal(e.code,'INVALID_PROVIDER_PROOF');assert.equal(e.status,400)
  assert.equal(e.message,'Payment proof could not be verified')
  return true
 })
}

test('empty/omitted/null optional VA accepts only an exact bound account after official SDK verification',async()=>{
 for(const patch of [{virtualAccountNumber:''},{virtualAccountNumber:null},{}]){
  const body=await event(patch)
  if(Object.keys(patch).length===0){delete (body.data as Record<string,unknown>).virtualAccountNumber;body.signature=(await signer.crypto.createSignatureFromObj(body.data,synthetic.checksumKey))!}
  const proof=await provider().verifyWebhook(body)
  assert.equal(proof.currencyEvidence,'signed_webhook');assert.equal(proof.orderCode,code)
 }
})

test('empty/omitted/null VA never authorizes primary-only or arbitrary recipient in a bound order',async()=>{
 for(const accountNumber of [credentials.accountNumber,'OTHERACCOUNT'])for(const virtualAccountNumber of ['',null])await rejected(await event({accountNumber,virtualAccountNumber}),'RECIPIENT_MISMATCH','recipient')
 await rejected(await event({virtualAccountNumber:va+'X'}),'RECIPIENT_MISMATCH','recipient')
 assert.equal((await provider().verifyWebhook(await event({accountNumber:credentials.accountNumber,virtualAccountNumber:va}))).currencyEvidence,'signed_webhook')
})

test('signature mismatch is classified before amount/currency/recipient checks; original payload is not normalized',async()=>{
 const valid=await event({virtualAccountNumber:va})
 for(const patch of [{signature:'0'.repeat(64)},{signature:''},{signature:123}])await rejected({...valid,...patch},'SIGNATURE_INVALID')
 await rejected({...valid,data:{...valid.data,virtualAccountNumber:null}},'SIGNATURE_INVALID','signature')
 await rejected({...valid,data:{...valid.data,currency:'USD'}},'SIGNATURE_INVALID','signature')
})

test('envelope/SDK type errors and signed settlement schema mismatch are distinct safe schema stages',async()=>{
 await rejected({data:[],signature:'0'.repeat(64)},'SCHEMA_MISMATCH','envelope')
 for(const patch of [{orderCode:String(code)},{amount:'29000'},{virtualAccountNumber:123},{description:'synthetic=unsafe'}])await rejected(await event(patch),'SCHEMA_MISMATCH','sdk_shape')
 for(const patch of [{amount:1},{currency:'USD'},{reference:''},{code:'01'}])await rejected(await event(patch),'SCHEMA_MISMATCH','settlement_schema')
})

test('wrong order/link/BIN stay refused and are not mislabeled as a signature problem',async()=>{
 await rejected(await event({orderCode:code+1}),'BINDING_MISMATCH','binding')
 await rejected(await event({paymentLinkId:'other-link'}),'BINDING_MISMATCH','binding')
 await rejected(await event({bin:'970415'}),'BIN_MISMATCH','bin')
 await rejected(await event({bin:''}),'BIN_MISMATCH','bin')
})

test('schema diagnostics do not contain unknown keys, values, signature, account or error details',async()=>{
 const body=await event({'SECRET_FIELD_DO_NOT_LOG':'sensitive=do-not-log'})
 await assert.rejects(()=>provider().verifyWebhook(body),(e:unknown)=>{
  assert.ok(e instanceof PilotWebhookRejection)
  const rendered=JSON.stringify(e)
  for(const hidden of ['SECRET_FIELD_DO_NOT_LOG','sensitive=do-not-log',credentials.accountNumber,va,body.signature,synthetic.checksumKey])assert.ok(!rendered.includes(hidden))
  assert.ok(!('cause'in e));return true
 })
})

test('valid registration probe remains ignored, not misclassified as a paid order',async()=>{
 await assert.rejects(()=>provider().verifyWebhook(webhook(123,{amount:3000})),PilotRegistrationProbe)
})

test('Billing service preserves safe classification and public API stays generic',async()=>{
 const service=new PilotBilling({} as never,{} as never,cfg,provider())
 const messages:string[]=[]
 const app=buildPilotApp(service,cfg,undefined,{level:'info',stream:new Writable({write(chunk,_encoding,done){messages.push(String(chunk));done()}})})
 try{
  const body=await event({virtualAccountNumber:va+'X'})
  const response=await app.inject({method:'POST',url:'/v1/billing/webhooks/payos',payload:body})
  assert.equal(response.statusCode,400)
  assert.deepEqual(response.json(),{error:{code:'INVALID_PROVIDER_PROOF',message:'Payment proof could not be verified'}})
  const logs=messages.flatMap(s=>s.trim().split('\n')).map(s=>JSON.parse(s))
  const diagnostic=logs.find(l=>l.event==='billing_webhook_rejected')
  assert.equal(diagnostic.rejectionCode,'RECIPIENT_MISMATCH');assert.equal(diagnostic.stage,'recipient')
  for(const hidden of [va,credentials.accountNumber,body.signature,synthetic.checksumKey,'virtualAccountNumber":'])assert.ok(!messages.join('').includes(hidden))
 }finally{await app.close()}
})
