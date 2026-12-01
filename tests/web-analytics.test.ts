import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {createGameplayAnalytics,ANALYTICS_KEY,DAY_MS} from '../mobile_app/src/analytics/core.ts'
import {sanitizeEvent} from '../mobile_app/src/analytics/schema.ts'
import {readWebAnalyticsConfig} from '../mobile_app/src/analytics/config.ts'
import {trackedSession} from '../mobile_app/src/analytics/session.ts'
import {createMvpMobileGame,createMobileSession} from '../mobile_app/src/game/session.ts'
import {analyticsCommand} from './helpers/web-analytics-game.ts'

function fixture(){
  const disk=new Map<string,string>(),sent:unknown[][]=[];let clock=Date.UTC(2026,10,29),fail=false
  const deps={configured:true,testMode:true,build:'local',now:()=>clock,uuid:randomUUID,
    hash:async(s:string)=>createHash('sha256').update(s).digest('hex'),
    storage:{getItem:async(k:string)=>disk.get(k)??null,setItem:async(k:string,v:string)=>{disk.set(k,v)}},
    send:async(events:unknown[])=>{if(fail)throw Error('offline');sent.push(structuredClone(events))}}
  return{disk,sent,deps,advance:(ms:number)=>{clock+=ms},fail:(v:boolean)=>{fail=v}}
}
const signal={key:'private-seed-never-upload',mode:'local' as const,completedLaps:[] as number[]}
test('fresh configured Web defaults ON in QA and friend mode; refresh preserves identity and visit',async()=>{
  for(const testMode of [true,false]){
    const f=fixture(),deps={...f.deps,testMode},a=createGameplayAnalytics(deps)
    await a.activate();await a.flush();assert.equal(a.getSnapshot().consent,'enabled')
    const saved=JSON.parse(f.disk.get(ANALYTICS_KEY)!),events=f.sent.flat() as {name:string;anonymousId:string;properties:Record<string,unknown>}[]
    assert.deepEqual(events.map(e=>e.name),['app_open']);assert.equal(events[0].properties.test_mode,testMode)
    const b=createGameplayAnalytics(deps);await b.activate();await b.flush()
    assert.equal(b.getSnapshot().consent,'enabled');assert.equal(JSON.parse(f.disk.get(ANALYTICS_KEY)!).anonymousId,saved.anonymousId)
    assert.equal(f.sent.flat().length,1,'same-visit refresh does not duplicate app_open')
  }
})
test('saved OFF survives refresh/update and blocks events, including with valid provider config',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(false)
  const off=f.disk.get(ANALYTICS_KEY)
  for(let restart=0;restart<2;restart++){
    const b=createGameplayAnalytics({...f.deps,build:'updated-release'});await b.activate();await b.gameStarted(signal,false);await b.flush()
    assert.equal(b.getSnapshot().consent,'disabled');assert.equal(f.disk.get(ANALYTICS_KEY),off)
  }
  assert.equal(f.sent.length,0)
})
test('missing config or read/write storage failure never enables or sends analytics',async()=>{
  const f=fixture(),unconfigured=createGameplayAnalytics({...f.deps,configured:false})
  await unconfigured.activate();await unconfigured.flush();assert.notEqual(unconfigured.getSnapshot().consent,'enabled');assert.equal(f.sent.length,0)
  for(const operation of ['getItem','setItem']){
    const bad=createGameplayAnalytics({...f.deps,storage:{...f.deps.storage,[operation]:async()=>{throw Error('denied')}}})
    await bad.activate();await bad.setConsent(true);await bad.flush()
    assert.equal(bad.getSnapshot().storageAvailable,false);assert.equal(bad.getSnapshot().consent,'disabled');assert.equal(f.sent.length,0)
  }
})
test('malformed saved preferences and legacy unknown never fall through to default ON',async()=>{
  for(const text of ['', '{', 'null','false','{}','{"version":2,"consent":"enabled"}',
    '{"version":1,"consent":true}','{"version":1,"consent":"invalid"}',
    '{"version":1,"consent":"unknown","games":[],"outbox":[]}',
    '{"version":1,"consent":"enabled"}',
    '{"version":1,"consent":"enabled","anonymousId":"broken","firstSeen":1,"games":[],"outbox":[]}']){
    const f=fixture();f.disk.set(ANALYTICS_KEY,text);const a=createGameplayAnalytics(f.deps)
    await a.activate();await a.gameStarted(signal,false);await a.flush()
    assert.notEqual(a.getSnapshot().consent,'enabled',text);assert.equal(f.sent.length,0,text)
  }
})
test('one game start, committed laps, result and explicit replay: stable anonymous ID, UUID and ordering',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(true)
  await a.gameStarted(signal,false);await a.gameStarted(signal,false)
  const after={...signal,completedLaps:[1,2,3,4],outcome:'victory' as const}
  await a.transition(signal,after);await a.transition(signal,after)
  await a.gameStarted({...signal,key:'new-game'},true);await a.flush()
  const es=f.sent.flat() as ReturnType<typeof sanitizeEvent>[];assert.deepEqual(es.map(e=>e!.name),['app_open','game_started','lap_completed','lap_completed','lap_completed','lap_completed','game_completed','game_started','replay_started'])
  assert.equal(new Set(es.map(e=>e!.id)).size,es.length);assert.equal(new Set(es.map(e=>e!.anonymousId)).size,1)
  assert.equal(es.find(e=>e!.name==='game_completed')!.properties.completed_four_laps,true)
  assert.equal(JSON.stringify(es).includes(signal.key),false);assert.ok(es.every(e=>e!.properties.platform==='web'&&e!.properties.test_mode===true))
})
test('retry retains UUID; refresh/resume never backfills old laps/results or another start',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(true);await a.gameStarted(signal,false)
  f.fail(true);await a.flush();const pending=JSON.parse(f.disk.get(ANALYTICS_KEY)!).outbox;assert.equal(pending.length,2)
  const b=createGameplayAnalytics(f.deps);await b.activate();await b.gameStarted(signal,false)
  const restored={...signal,completedLaps:[1,2],outcome:undefined};await b.transition(restored,restored)
  f.fail(false);await b.flush();const sent=f.sent.flat() as {id:string}[];assert.deepEqual(sent.map(e=>e.id),pending.map((e:{id:string})=>e.id))
  assert.equal(sent.length,2)
  await b.transition(restored,{...restored,outcome:'insolvent'});await b.flush()
  const last=f.sent.at(-1)![0] as {properties:Record<string,unknown>};assert.equal(last.properties.completed_laps,2);assert.equal(last.properties.completed_four_laps,false)
})
test('actual return days since first_seen, not fabricated retention; revoke clears old identity/outbox',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(true);await a.flush()
  a.background();f.advance(DAY_MS*7);await a.activate();await a.flush()
  const es=f.sent.flat() as {name:string;anonymousId:string;properties:Record<string,unknown>}[];assert.equal(es.filter(e=>e.name==='return_visit').length,1);assert.equal(es.at(-1)!.properties.days_since_first_seen,7)
  await a.setConsent(false);assert.equal(JSON.parse(f.disk.get(ANALYTICS_KEY)!).outbox.length,0)
  await a.setConsent(true);await a.flush();assert.notEqual((f.sent.at(-1)![0] as {anonymousId:string}).anonymousId,es[0].anonymousId)
})
test('production requires explicit build approval AND canonical domain; local/preview/bot cannot be friend traffic',()=>{
  const env={VITE_EXE_POSTHOG_KEY:'phc_public_test_fixture',VITE_EXE_POSTHOG_HOST:'https://us.i.posthog.com',VITE_EXE_ANALYTICS_TEST_MODE:'0'}
  assert.equal(readWebAnalyticsConfig(env,{approvedProduction:false,hostname:'localhost',synthetic:false})!.testMode,true)
  assert.equal(readWebAnalyticsConfig(env,{approvedProduction:true,hostname:'preview.vercel.app',synthetic:false})!.testMode,true)
  assert.equal(readWebAnalyticsConfig(env,{approvedProduction:true,hostname:'boardgame-exe-mobile-preview.vercel.app',synthetic:true})!.testMode,true)
  assert.equal(readWebAnalyticsConfig(env,{approvedProduction:true,hostname:'boardgame-exe-mobile-preview.vercel.app',synthetic:false})!.testMode,false)
  assert.equal(readWebAnalyticsConfig({...env,VITE_EXE_POSTHOG_KEY:'phx_private'},{approvedProduction:true,hostname:'localhost',synthetic:false}),null)
})

test('fresh games sharing a seed have distinct IDs; restore continues the latest ID',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(true)
  await a.gameStarted({...signal,instance:randomUUID()},false);await a.gameStarted({...signal,instance:randomUUID()},false);await a.flush()
  const starts=(f.sent.flat() as {name:string;properties:Record<string,unknown>}[]).filter(e=>e.name==='game_started')
  assert.notEqual(starts[0].properties.game_id,starts[1].properties.game_id)
  const b=createGameplayAnalytics(f.deps);await b.activate();await b.transition(signal,{...signal,completedLaps:[1]});await b.flush()
  assert.equal((f.sent.at(-1)![0] as {properties:Record<string,unknown>}).properties.game_id,starts[1].properties.game_id)
})

test('real canonical Web transitions match uninstrumented engine and emit laps/result exactly once',async()=>{
  const f=fixture(),analytics=createGameplayAnalytics(f.deps);await analytics.activate();await analytics.setConsent(true)
  const game=createMvpMobileGame('web-analytics-full-1',0,1),session=trackedSession(game,analytics,true),plain=createMobileSession(game)
  for(let i=0;session.getSnapshot().phase!=='finished'&&i<500;i++){
    const before=session.getSnapshot(),command=analyticsCommand(before)
    assert.equal(session.dispatch(command,before),true);assert.equal(session.dispatch(command,before),false)
    assert.equal(plain.dispatch(command,plain.getSnapshot()),true);assert.deepEqual(session.getSnapshot(),plain.getSnapshot())
  }
  assert.equal(session.getSnapshot().phase,'finished');assert.equal(session.getSnapshot().summaries.length,4)
  await analytics.transition({...signal,key:'wait'}, {...signal,key:'wait'}) // drains the serialized observer lane
  await analytics.flush()
  const events=f.sent.flat() as {name:string;properties:Record<string,unknown>}[]
  assert.deepEqual(events.filter(e=>e.name==='lap_completed').map(e=>e.properties.lap),[1,2,3,4])
  assert.equal(events.filter(e=>e.name==='game_completed').length,1)
  assert.equal(events.filter(e=>e.name==='game_started').length,1)
  assert.equal(events.find(e=>e.name==='game_completed')!.properties.completed_four_laps,true)
})

test('schema strips private/SDK extras and rejects Android events on Web transport',async()=>{
  const f=fixture(),a=createGameplayAnalytics(f.deps);await a.activate();await a.setConsent(true);await a.flush()
  const event=f.sent[0][0] as {properties:Record<string,unknown>}
  const clean=sanitizeEvent({...event,properties:{...event.properties,email:'private',cash:29000,save:{secret:true},$current_url:'https://x/?token=secret'}})!
  assert.equal('email' in clean.properties,false);assert.equal('cash' in clean.properties,false);assert.equal('$current_url' in clean.properties,false)
  assert.equal(sanitizeEvent({...event,properties:{...event.properties,platform:'android'}}),null)
  assert.equal(sanitizeEvent({...event,name:'$identify'}),null)
})

test('revoke aborts an in-flight upload and cannot resurrect the deleted queue',async()=>{
  const f=fixture();let signal:AbortSignal|undefined,started!:()=>void
  const entered=new Promise<void>(resolve=>{started=resolve})
  const a=createGameplayAnalytics({...f.deps,send:async(_events,request)=>{signal=request;started();await new Promise<void>((_resolve,reject)=>request.addEventListener('abort',()=>reject(Error('revoked')),{once:true}))}})
  await a.activate();await a.setConsent(true);const upload=a.flush();await entered
  const off=a.setConsent(false);assert.equal(signal!.aborted,true);await off;await upload
  assert.equal(JSON.parse(f.disk.get(ANALYTICS_KEY)!).outbox.length,0);assert.equal(a.getSnapshot().consent,'disabled')
})

test('missing browser UUID capability or a throwing observer cannot prevent gameplay',()=>{
  const game=createMvpMobileGame('web-fail-open',0,1),broken={gameStarted:()=>{throw Error('analytics unavailable')},transition:()=>{throw Error('analytics unavailable')}}
  const property=Object.getOwnPropertyDescriptor(globalThis,'crypto')!
  try{
    Object.defineProperty(globalThis,'crypto',{value:{randomUUID:()=>{throw Error('unavailable')}},configurable:true})
    const session=trackedSession(game,broken,true);assert.equal(session.dispatch({type:'advance'},game),true)
  }finally{Object.defineProperty(globalThis,'crypto',property)}
  const session=trackedSession(game,broken,true);assert.equal(session.dispatch({type:'advance'},game),true)
})
