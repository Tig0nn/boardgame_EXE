/// <reference types="node" />
import {createHash} from 'node:crypto'
import {restoreSavedGame} from '../../game/saved-game.ts'
import {canChoose,decide} from '../../game/engine.ts'

/** Stateless, immediate decision preview using the unchanged canonical engine.
 * Game input exists only in RAM; billing persists only the request fingerprint. */
export function prepareWhatIf(raw:unknown){
 const input=raw as {requestId:string;log:string;optionId:string}
 if(!input || typeof input.requestId!=='string' || !/^[0-9a-f-]{36}$/i.test(input.requestId) || typeof input.log!=='string' || input.log.length>1_000_000 || typeof input.optionId!=='string' || input.optionId.length>64) throw Error('WHATIF_INPUT_INVALID')
 try{
  const game=restoreSavedGame(input.log)
  if(!canChoose(game,input.optionId))throw Error('CHOICE_UNAVAILABLE')
  const next=decide(game,input.optionId)
  return {requestId:input.requestId,fingerprint:createHash('sha256').update(JSON.stringify([input.log,input.optionId])).digest('hex'),result:{
   cashDelta:next.portfolio.cash-game.portfolio.cash,debtDelta:next.portfolio.debt-game.portfolio.debt,
   obligationsDelta:next.obligations-game.obligations,pendingFunding:next.pendingPayment?.remaining??0,
  }}
 }catch{throw Error('WHATIF_INPUT_INVALID')}
}
