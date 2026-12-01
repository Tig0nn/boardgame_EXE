import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createGameplayAnalytics, ANALYTICS_KEY } from '../mobile_app/src/analytics/core.ts'
import type { AnalyticsEvent, GameSignal } from '../mobile_app/src/analytics/schema.ts'
import { chapterSignal, observeChapterStart, observeChapterTransition } from '../mobile_app/src/analytics/chapters.ts'
import { createRealEstateRun, reduceRealEstateRun, type RealEstateAction } from '../src/game/chapter2-realestate/index.ts'
import { createCoffeeRun, reduceCoffeeRun, type CoffeeAction } from '../src/game/chapter2-coffee/index.ts'

function fixture() {
  const disk = new Map<string,string>(), sent: AnalyticsEvent[] = []
  const dependencies = { configured: true, testMode: true, build: 'recovery-local', now: () => Date.UTC(2026,11,1), uuid: randomUUID,
    hash: async (s:string) => createHash('sha256').update(s).digest('hex'),
    storage: { getItem: async(k:string) => disk.get(k) ?? null, setItem: async(k:string,v:string) => { disk.set(k,v) } },
    send: async(events:AnalyticsEvent[]) => { sent.push(...structuredClone(events)) } }
  return { disk, sent, dependencies, analytics: createGameplayAnalytics(dependencies) }
}
const chapter2: GameSignal & { chapterId: string; totalLaps: number } = {
  key: 'chapter-2:local-test', mode:'local', chapterId:'chapter-2', totalLaps:8, completedLaps:[],
}

test('immediate player action during asynchronous startup is not lost', async() => {
  const f=fixture(), opening=f.analytics.activate()
  const start=f.analytics.gameStarted({key:'immediate',mode:'local',completedLaps:[]},false)
  await opening; await start; await f.analytics.flush()
  assert.deepEqual(f.sent.map(e=>e.name),['app_open','game_started'])
})

test('Chapter 2 reports eight canonical rounds, not a four-lap completion', async() => {
  const f=fixture(); await f.analytics.activate(); await f.analytics.gameStarted(chapter2,false)
  let before=chapter2
  for(let round=1;round<=8;round++) {
    const next={...chapter2,completedLaps:Array.from({length:round},(_,i)=>i+1),outcome:round===8?'defeat' as const:undefined}
    await f.analytics.transition(before,next); await f.analytics.transition(before,next); before=next
  }
  await f.analytics.flush()
  assert.deepEqual(f.sent.filter(e=>e.name==='lap_completed').map(e=>e.properties.lap),[1,2,3,4,5,6,7,8])
  const result=f.sent.find(e=>e.name==='game_completed')!
  assert.equal(result.properties.completed_laps,8); assert.equal(result.properties.completed_four_laps,false)
  assert.equal(result.properties.chapter_id,'chapter-2'); assert.equal(result.properties.total_laps,8)
  assert.equal(new Set(f.sent.map(e=>e.id)).size,f.sent.length)
})

test('Chapter 2 early finish at round four is not a completed four-round game; reload keeps later lap dedupe', async()=>{
  const f=fixture(); await f.analytics.activate(); await f.analytics.gameStarted(chapter2,false)
  const four={...chapter2,completedLaps:[1,2,3,4]}
  await f.analytics.transition(chapter2,four)
  await f.analytics.transition(four,{...four,outcome:'insolvent'}); await f.analytics.flush()
  assert.equal(f.sent.find(e=>e.name==='game_completed')!.properties.completed_four_laps,false)
  const other={...chapter2,key:'chapter-2:another'}; await f.analytics.gameStarted(other,false)
  const six={...other,completedLaps:[1,2,3,4,5,6]}; await f.analytics.transition(other,six); await f.analytics.flush()
  const restarted=createGameplayAnalytics(f.dependencies); await restarted.activate()
  await restarted.transition(six,six); await restarted.flush()
  assert.deepEqual(JSON.parse(f.disk.get(ANALYTICS_KEY)!).games.at(-1).laps,[1,2,3,4,5,6])
  assert.equal(f.sent.filter(e=>e.name==='lap_completed'&&e.properties.lap===6).length,1)
})

test('actual eight-round Chapter 2 reducer is unchanged; restore emits only newly committed reports',async()=>{
  const f=fixture(); await f.analytics.activate()
  let state=createRealEstateRun('analytics-eight-round-recovery',{startingCash:90_000_000,initialDebt:0}), plain=structuredClone(state)
  observeChapterStart(f.analytics,state)
  for(let step=0;state.phase!=='finished'&&step<150;step++) {
    let action:RealEstateAction
    if(state.phase==='intro_npc') action={type:'resolve_npc',choiceId:state.pendingNpc!.choices[0].id}
    else if(state.phase==='event') action={type:'resolve_event'}
    else if(state.phase==='sunrise_miniboss') action={type:'resolve_sunrise',choiceId:'skip'}
    else if(state.phase==='boss_wave') action={type:'resolve_boss_wave',choiceId:({1:'repay_half',2:'pay_debt',3:'hold_steady',4:'finish_boss'} as const)[state.bossWave!.wave]}
    else if(state.phase==='round_report') action={type:'next_round'}
    else action={type:state.rolledThisRound?'end_round':'roll_dice'}
    const before=state; state=reduceRealEstateRun(before,action); plain=reduceRealEstateRun(plain,action)
    observeChapterTransition(f.analytics,before,state); observeChapterTransition(f.analytics,before,state)
    assert.deepEqual(state,plain,'instrumentation must not mutate canonical state')
  }
  assert.equal(state.phase,'finished'); assert.equal(state.reports.length,8)
  await f.analytics.flush()
  assert.equal(f.sent.filter(e=>e.name==='game_started').length,1)
  assert.deepEqual(f.sent.filter(e=>e.name==='lap_completed').map(e=>e.properties.lap),[1,2,3,4,5,6,7,8])
  assert.equal(f.sent.filter(e=>e.name==='game_completed').length,1)
  const resumed=fixture(); await resumed.analytics.activate()
  await resumed.analytics.transition(chapterSignal(state),chapterSignal(state)); await resumed.analytics.flush()
  assert.deepEqual(resumed.sent.map(e=>e.name),['app_open'],'finished save does not backfill')
})

test('Chapter adapters fail open when observer is unavailable and namespace seeds across chapters',()=>{
  const state=createRealEstateRun('same-seed'), broken={gameStarted:()=>{throw Error('offline')},transition:()=>{throw Error('offline')}}
  const before=structuredClone(state)
  assert.doesNotThrow(()=>observeChapterStart(broken,state)); assert.doesNotThrow(()=>observeChapterTransition(broken,state,{...state}))
  assert.deepEqual(state,before)
  assert.equal(chapterSignal(state).key,'chapter-2:same-seed')
})

test('current main Coffee Chapter 2 emits six committed monthly laps and preserves every reducer result',async()=>{
  const f=fixture();await f.analytics.activate()
  let run=createCoffeeRun('analytics-coffee-six',{startingCash:90_000_000,initialDebt:0}),plain=structuredClone(run)
  observeChapterStart(f.analytics,run)
  for(let step=0;run.phase!=='finished'&&step<300;step++){
    const action:CoffeeAction=run.phase==='setup'?{type:'select_model',modelId:'cart'}
      :run.phase==='rolling'?{type:'roll_dice'}:run.phase==='month_report'?{type:'continue_month'}
      :{type:'resolve_encounter',choiceId:run.pendingEncounter!.choices.at(-1)!.id}
    const before=run;run=reduceCoffeeRun(run,action);plain=reduceCoffeeRun(plain,action)
    observeChapterTransition(f.analytics,before,run);observeChapterTransition(f.analytics,before,run)
    assert.deepEqual(run,plain)
  }
  assert.equal(run.phase,'finished');assert.equal(run.reports.length,6)
  await f.analytics.flush()
  assert.deepEqual(f.sent.filter(e=>e.name==='lap_completed').map(e=>e.properties.lap),[1,2,3,4,5,6])
  const result=f.sent.find(e=>e.name==='game_completed')!
  assert.equal(result.properties.completed_laps,6);assert.equal(result.properties.total_laps,6)
  assert.equal(result.properties.completed_four_laps,false)
  assert.equal(f.sent.filter(e=>e.name==='game_started').length,1)
})

test('Coffee early ending after four months never counts as a completed four-lap game',async()=>{
  const f=fixture();await f.analytics.activate()
  const before={...chapter2,totalLaps:6},after={...before,completedLaps:[1,2,3,4],outcome:'insolvent' as const}
  await f.analytics.gameStarted(before,false);await f.analytics.transition(before,after);await f.analytics.flush()
  const result=f.sent.find(e=>e.name==='game_completed')!
  assert.equal(result.properties.completed_laps,4);assert.equal(result.properties.completed_four_laps,false)
  assert.equal(result.properties.total_laps,6)
})
