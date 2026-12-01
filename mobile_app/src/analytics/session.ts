import {victory} from '../../../src/game/selectors.ts'
import type {GameState} from '../../../src/game/types.ts'
import {createMobileSession} from '../game/session.ts'
import type {createGameplayAnalytics} from './core.ts'
type Observer=Pick<ReturnType<typeof createGameplayAnalytics>,'gameStarted'|'transition'>
export const gameSignal=(game:GameState)=>({key:game.seed,mode:'local' as const,completedLaps:game.summaries.map(s=>s.lap),
  outcome:game.phase==='finished'?game.termination==='insolvent'?'insolvent' as const:victory(game).won?'victory' as const:'defeat' as const:undefined})

/** Observes committed immutable snapshots before React subscribers; never changes dispatch. */
export function trackedSession(game:GameState,observer:Observer,fresh=false,replay=false){
  const session=createMobileSession(game)
  let instance:string|undefined
  try{if(fresh)instance=crypto.randomUUID()}catch{return session} // Older/insecure browsers still play.
  const signal=(state:GameState)=>({...gameSignal(state),instance})
  let previous=game
  try{if(fresh)void observer.gameStarted(signal(game),replay).catch(()=>{})}catch{/* fail-open gameplay */}
  session.subscribe(()=>{
    const next=session.getSnapshot(),before=previous;previous=next
    try{void observer.transition(signal(before),signal(next)).catch(()=>{})}catch{/* fail-open gameplay */}
  })
  return session
}
