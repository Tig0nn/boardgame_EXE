import {eventsForGame} from '../../src/data/events.ts'
import {canChoose} from '../../src/game/engine.ts'
import {fundingSources} from '../../src/game/transactions.ts'
import type {GameState} from '../../src/game/types.ts'
import type {MobileCommand} from '../../mobile_app/src/game/session.ts'
export function analyticsCommand(s:GameState):MobileCommand {
  if(s.phase==='rolling')return{type:'roll'}
  if(s.phase==='event'){
    const options=eventsForGame(s).find(e=>e.id===s.eventId)!.options
    const chosen=options.find(o=>o.id==='skip'&&canChoose(s,o.id))??options.find(o=>canChoose(s,o.id))
    if(!chosen)throw Error('No legal fixture choice')
    return{type:'choose',id:chosen.id}
  }
  if(s.phase==='funding'){
    const source=fundingSources(s)[0],lot=s.deposits.find(d=>d.status==='active')
    return{type:'fund',source,amount:source==='savings'?lot!.principal:source==='debt'?Math.min(s.pendingPayment!.remaining,s.borrowingLimit-s.portfolio.debt):s.portfolio[source],lotId:lot?.id}
  }
  return{type:'advance'}
}
