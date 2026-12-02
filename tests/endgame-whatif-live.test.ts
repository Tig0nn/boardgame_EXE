import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { advance, roll, decide, canChoose, fundPayment } from '../src/game/engine.ts'
import { createMultiCourseGame } from '../src/game/new-game.ts'
import { eventsForGame } from '../src/data/events.ts'
import { serializeLog } from '../src/game/log.ts'
import { prepareEndgameWhatIf } from '../src/pro/server/endgame-what-if.ts'
import { saveGameLocally } from '../src/game/saved-game.ts'
import handler from '../api/pro/what-if.ts'

export function finishedFixture(seed='endgame-live-1') {
 let game=createMultiCourseGame(seed)
 for(let i=0;i<1000&&game.phase!=='finished';i++){
  if(game.phase==='rolling')game=roll(game)
  else if(game.phase==='funding')game=fundPayment(game,'debt',game.pendingPayment!.remaining)
  else if(game.phase==='event'){
   const options=eventsForGame(game).find(e=>e.id===game.eventId)!.options.filter(o=>canChoose(game,o.id))
   const choice=options.find(o=>o.id==='skip')??options[0]
   game=decide(game,choice.id)
  }else game=advance(game)
 }
 return game
}
test('real canonical four-lap history: catalog, alternate replay, stable proof and original immutability',async()=>{
 const game=finishedFixture(),original=serializeLog(game)
 let log='';assert.ok(saveGameLocally(game,{setItem:(_key,value)=>{log=value}}))
 assert.ok(Buffer.byteLength(JSON.stringify({log}))<4_000_000,'fits Vercel request limit')
 assert.equal(game.phase,'finished');assert.deepEqual(game.summaries.map(s=>s.lap),[1,2,3,4])
 const catalog=(await prepareEndgameWhatIf({operation:'catalog',log})).catalog!
 assert.ok(catalog.length>0)
 let success=false
 for(const d of catalog){for(const option of d.options){
  try{
   const input={log,sequence:d.sequence,optionId:option.id,requestId:randomUUID()}
   const reply=await prepareEndgameWhatIf(input)
   assert.deepEqual(reply.result?.completedLaps,[1,2,3,4]);assert.equal(reply.result?.proof.alternativeReplay,true)
   assert.deepEqual(await prepareEndgameWhatIf(input),reply)
   assert.equal(serializeLog(game),original)
   const oldEnv={...process.env},oldFetch=globalThis.fetch
   try {
    process.env.SUPABASE_URL='https://fixture.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service-key';process.env.PRO_GUEST_SECRET='s'.repeat(64)
    const seen=new Set<string>();let premium=false,calls=0
    globalThis.fetch=async(_url,init)=>{
     calls++;const body=JSON.parse(String(init?.body));const allowed=premium||seen.has(body.p_request)||seen.size<2
     if(allowed&&body.p_request)seen.add(body.p_request)
     return new Response(JSON.stringify({allowed,premium,remaining:premium?null:2-seen.size,day:'2026-12-02'}))
    }
    const post=async(body:unknown)=>{let value:Record<string,unknown>={};const res={statusCode:0,setHeader(){},end(text:string){value=JSON.parse(text)}};await handler({method:'POST',headers:{},body} as never,res as never);return {status:res.statusCode,value}}
    assert.equal((await post({mode:'endgame',operation:'catalog',log})).status,200);assert.equal(calls,0)
    assert.equal((await post({mode:'endgame',...input,sequence:999999})).status,422);assert.equal(calls,0)
    assert.equal((await post({mode:'endgame',...input})).status,200)
    assert.equal((await post({mode:'endgame',...input})).status,200);assert.equal(seen.size,1)
    assert.equal((await post({mode:'endgame',...input,requestId:randomUUID()})).status,200)
    assert.equal((await post({mode:'endgame',...input,requestId:randomUUID()})).status,429)
    premium=true;assert.equal((await post({mode:'endgame',...input,requestId:randomUUID()})).status,200)
   }finally{process.env=oldEnv;globalThis.fetch=oldFetch}
   success=true;break
  }catch(error){if(error instanceof assert.AssertionError)throw error}
 }if(success)break}
 assert.ok(success,'at least one fully verified alternate ending')
})
test('invalid or unfinished replay is rejected before any quota commit',async()=>{
 const game=finishedFixture();let log='';saveGameLocally(game,{setItem:(_key,value)=>{log=value}})
 await assert.rejects(prepareEndgameWhatIf({log,sequence:999999,optionId:'forged',requestId:randomUUID()}))
 await assert.rejects(prepareEndgameWhatIf({log:serializeLog(createMultiCourseGame('unfinished')),operation:'catalog'}))
 const tampered=JSON.parse(log);tampered.state.portfolio.cash++
 await assert.rejects(prepareEndgameWhatIf({log:JSON.stringify(tampered),operation:'catalog'}))
})
