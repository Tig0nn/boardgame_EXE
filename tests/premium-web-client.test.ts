import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createPremiumStore,type PremiumAuth,type PremiumSession} from '../mobile_app/src/premium/client.ts'
import {MasterSessionManager} from '../src/game/master-session.ts'

const a=randomUUID(),b=randomUUID(),date='2026-12-02T06:00:00Z',expires='2027-01-01T06:00:00Z'
function fixture(){
 let session:PremiumSession|null=null,rights=false,remaining=2,blocked=false
 const requests:Array<{path:string;method:string;body:unknown}>=[]
 const auth:PremiumAuth={read:async()=>session,login:async()=>{session={id:a,token:'synthetic-jwt'}},logout:async()=>{session=null},subscribe:()=>()=>{}}
 const send:typeof fetch=async(input,init)=>{
  const path=String(input),body=init?.body?JSON.parse(String(init.body)):undefined;requests.push({path,method:init?.method??'GET',body})
  if(blocked)throw Error('synthetic offline')
  if(path.endsWith('/access'))return Response.json({premium:rights,expiresAt:rights?expires:null,remaining:rights?null:remaining,serverTime:date})
  if(path.endsWith('/products'))return Response.json({products:[{sku:'exe_premium_30d',amountVnd:29000,currency:'VND',durationDays:30,autoRenew:false,purchasable:false}]})
  if(path.endsWith('/orders'))return Response.json({orders:[]})
  if(path.endsWith('/what-if/preview')){
   if(!rights&&remaining===0)return Response.json({error:{code:'WHATIF_DAILY_LIMIT'}},{status:429})
   if(!rights)remaining--
   return Response.json({authorized:true,requestId:body.requestId,premium:rights,remaining:rights?null:remaining,result:{cashDelta:-1,debtDelta:0,obligationsDelta:0,pendingFunding:0}})
  }
  throw Error('Unexpected synthetic request')
 }
 let clock=100
 const store=createPremiumStore(auth,send,()=>clock)
 return {store,requests,auth,setSession:(v:PremiumSession|null)=>{session=v},setPremium:(v:boolean)=>{rights=v},offline:()=>{blocked=true},advance:()=>{clock+=720*3600000}}
}
test('guest plays without login; server remaining is shown and no client boolean creates Premium',async()=>{
 const f=fixture();await f.store.refresh()
 assert.equal(f.store.getSnapshot().owner,null);assert.equal(f.store.getSnapshot().remaining,2)
 await f.store.previewWhatIf(randomUUID(),'synthetic-local-game','pay')
 assert.equal(f.store.getSnapshot().remaining,1)
 await f.store.previewWhatIf(randomUUID(),'synthetic-local-game','defer')
 await assert.rejects(()=>f.store.previewWhatIf(randomUUID(),'synthetic-local-game','pay'))
 await f.store.buy();assert.ok(!f.requests.some(r=>r.method==='POST'&&r.path.endsWith('/orders')))
 assert.equal(f.store.getSnapshot().premium,false)
})
test('real-auth adapter is required before purchase, switches OFF cause no payment POST, logout clears rights',async()=>{
 const f=fixture();await f.store.login('synthetic@example.test','not-a-real-password')
 assert.equal(f.store.getSnapshot().owner,a)
 await f.store.buy();assert.ok(!f.requests.some(r=>r.method==='POST'&&r.path.endsWith('/orders')))
 f.setPremium(true);await f.store.refresh();assert.equal(f.store.getSnapshot().premium,true)
 f.setSession({id:b,token:'synthetic-b'});f.setPremium(false);await f.store.refresh()
 assert.equal(f.store.getSnapshot().owner,b);assert.equal(f.store.getSnapshot().premium,false)
 await f.store.logout();assert.equal(f.store.getSnapshot().owner,null);assert.equal(f.store.getSnapshot().order,null)
})
test('expiry uses elapsed monotonic time, and offline rights fail closed without affecting saves',async()=>{
 const f=fixture();await f.store.login('synthetic@example.test','not-a-real-password');f.setPremium(true);await f.store.refresh()
 f.advance();f.store.tick();assert.equal(f.store.getSnapshot().premium,false)
 f.offline();await f.store.refresh();assert.equal(f.store.getSnapshot().ready,false)
 assert.equal(f.store.getSnapshot().remaining,null)
})
test('stale A response cannot become B Premium after a switch',async()=>{
 let session:PremiumSession|null={id:a,token:'synthetic-a'},resolveAccess:(value:Response)=>void=()=>{}
 let blocked=true
 const auth:PremiumAuth={read:async()=>session,login:async()=>{},logout:async()=>{},subscribe:()=>()=>{}}
 const store=createPremiumStore(auth,async(input)=>{
  if(String(input).endsWith('/access')){
   if(blocked){blocked=false;return new Promise<Response>(resolve=>{resolveAccess=resolve})}
   return Response.json({premium:false,expiresAt:null,remaining:2,serverTime:date})
  }
  return Response.json(String(input).endsWith('/products')?{products:[{sku:'exe_premium_30d',amountVnd:29000,currency:'VND',durationDays:30,autoRenew:false,purchasable:false}]}:{orders:[]})
 })
 const first=store.refresh();await new Promise(resolve=>setTimeout(resolve,0))
 session={id:b,token:'synthetic-b'};await store.refresh()
 resolveAccess(Response.json({premium:true,expiresAt:expires,remaining:null,serverTime:date}));await first
 assert.equal(store.getSnapshot().owner,b);assert.equal(store.getSnapshot().premium,false)
})
test('cached Pro in a local save cannot override verified Free or chapter progression',()=>{
 const master=new MasterSessionManager();master.setTier('pro')
 assert.equal(master.getChapters('free').find(c=>c.id==='chapter-4')?.lockReason,'pro')
 assert.equal(master.selectChapter('chapter-4','free'),false)
 assert.equal(master.getChapters('pro').find(c=>c.id==='chapter-4')?.lockReason,'progression')
 for(const id of ['chapter-1','chapter-2','chapter-3'])master.markChapterProgress(id,'completed',1)
 assert.equal(master.selectChapter('chapter-4','pro'),true)
 assert.equal(master.selectChapter('chapter-5','pro'),false)
})
