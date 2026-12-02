import {createHash} from 'node:crypto'
import {z} from 'zod'
import {restoreSavedGame} from '../../../../src/game/saved-game.ts'
import {canChoose,decide} from '../../../../src/game/engine.ts'
import {ApiError} from '../errors.ts'

/** Stateless, immediate decision preview using the unchanged canonical engine.
 * Game input exists only in RAM; billing persists only the request fingerprint. */
export function prepareWhatIf(raw:unknown){
 const input=z.object({requestId:z.uuid(),log:z.string().max(1_000_000),optionId:z.string().min(1).max(64)}).strict().parse(raw)
 try{
  const game=restoreSavedGame(input.log)
  if(!canChoose(game,input.optionId))throw Error('CHOICE_UNAVAILABLE')
  const next=decide(game,input.optionId)
  return {requestId:input.requestId,fingerprint:createHash('sha256').update(JSON.stringify([input.log,input.optionId])).digest('hex'),result:{
   cashDelta:next.portfolio.cash-game.portfolio.cash,debtDelta:next.portfolio.debt-game.portfolio.debt,
   obligationsDelta:next.obligations-game.obligations,pendingFunding:next.pendingPayment?.remaining??0,
  }}
 }catch{throw new ApiError(400,'WHATIF_INPUT_INVALID','No valid decision preview is available')}
}
