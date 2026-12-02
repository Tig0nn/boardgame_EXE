import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/pro/what-if.ts'
import {createGame,advance,roll,canChoose} from '../src/game/engine.ts'
import {eventsForGame} from '../src/data/events.ts'
import {serializeLog} from '../src/game/log.ts'
import {randomUUID} from 'node:crypto'

async function fixture(run:()=>Promise<void>) {
 const old={...process.env},fetch=globalThis.fetch,log=console.error
 process.env.SUPABASE_URL='https://fixture.supabase.co'
 process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service-key'
 process.env.PRO_GUEST_SECRET='s'.repeat(64)
 process.env.PRO_PURCHASES_ENABLED='0'
 try {await run()} finally {process.env=old;globalThis.fetch=fetch;console.error=log}
}
async function request(method='GET',body?:unknown,cookie?:string) {
 const headers:Record<string,string>={}
 let result:Record<string,unknown>={}
 const res={statusCode:0,setHeader(name:string,value:string){headers[name]=value},end(value?:string){result=JSON.parse(value??'{}')}}
 await handler({method,headers:cookie?{cookie}:{},body} as never,res as never)
 return {status:res.statusCode,body:result,cookie:headers['Set-Cookie']?.split(';')[0]}
}
test('guest route exposes only safe stage/code for missing secret, never secret/cookie/token',()=>fixture(async()=>{
 process.env.PRO_GUEST_SECRET='short-test-value'
 const messages:unknown[]=[];console.error=(...args)=>{messages.push(args)}
 const r=await request()
 assert.equal(r.status,503)
 assert.equal(r.body.code,'GUEST_SECRET_REQUIRED')
 assert.equal(JSON.stringify([messages,r.body]).includes('short-test-value'),false)
}))
test('guest GET 200; two previews, stable retry and third use 429; no game mutation',()=>fixture(async()=>{
 const seen=new Set<string>();globalThis.fetch=async(_input,init)=>{
  const i=JSON.parse(String(init?.body)),allowed=!i.p_request||seen.has(i.p_request)||seen.size<2
  if(i.p_request&&allowed)seen.add(i.p_request)
  return new Response(JSON.stringify({allowed,premium:false,remaining:2-seen.size,day:'2026-12-02'}),{status:200})
 }
 const first=await request();assert.equal(first.status,200);assert.ok(first.cookie)
 const game=roll(advance(createGame('main-whatif-fixture',0))),log=serializeLog(game)
 const option=eventsForGame(game).find(e=>e.id===game.eventId)!.options.find(o=>canChoose(game,o.id))!
 const body={requestId:randomUUID(),log,optionId:option.id}
 assert.equal((await request('POST',body,first.cookie)).status,200)
 assert.equal((await request('POST',body,first.cookie)).status,200)
 assert.equal((await request('POST',{...body,requestId:randomUUID()},first.cookie)).status,200)
 assert.equal((await request('POST',{...body,requestId:randomUUID()},first.cookie)).status,429)
 assert.equal(seen.size,2);assert.equal(serializeLog(game),log)
}))
test('Supabase REST refusal is classified without logging response body or credentials',()=>fixture(async()=>{
 globalThis.fetch=async()=>new Response('sensitive upstream body',{status:401})
 const messages:unknown[]=[];console.error=(...args)=>{messages.push(args)}
 const r=await request();assert.equal(r.status,503);assert.equal(r.body.code,'RPC_HTTP_401')
 assert.equal(JSON.stringify([messages,r.body]).includes('sensitive upstream body'),false)
 assert.equal(JSON.stringify([messages,r.body]).includes('synthetic-service-key'),false)
}))
