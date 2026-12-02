import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {GameState,Option} from '../../../src/game/types'
import {serializeLog} from '../../../src/game/log'
import {money} from '../../../src/game/format'
import {canChoose} from '../../../src/game/engine'
import {premium} from '../premium/runtime'

/** Preview does not dispatch a gameplay action or write the local save. */
export function PremiumWhatIf({game,options}:{game:GameState;options:Option[]}){
 const state=useSyncExternalStore(premium.subscribe,premium.getSnapshot,premium.getSnapshot)
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const keys=useRef(new Map<string,string>()),latest=useRef(game)
 useEffect(()=>{latest.current=game},[game])
 const available=options.filter(option=>canChoose(game,option.id))
 if(available.length<2)return null
 async function preview(optionId:string){
  if(busy)return
  const source=game,key=[source.seed,source.turn,source.eventId,source.log.length,optionId].join(':')
  let requestId=keys.current.get(key);if(!requestId){requestId=crypto.randomUUID();keys.current.set(key,requestId)}
  setBusy(true);setMessage('')
  try{
   const result=await premium.previewWhatIf(requestId,serializeLog(source),optionId)
   if(latest.current!==source)return
   setMessage(`Thay đổi ngay sau lựa chọn: tiền mặt ${money(result.cashDelta)}, nợ ${money(result.debtDelta)}, nghĩa vụ ${money(result.obligationsDelta)}.${result.pendingFunding?' Còn cần huy động '+money(result.pendingFunding)+'.':''} Ván hiện tại không thay đổi.`)
  }catch{if(latest.current===source)setMessage('Chưa thể chạy What-if. Kiểm tra kết nối hoặc lượt còn lại trong Cài đặt.')}
  finally{setBusy(false)}
 }
 return <details className="premium-card"><summary>What-if · {state.ready?(state.premium?'Không giới hạn':`${state.remaining??0} lượt còn lại`):'Chưa xác minh lượt'}</summary>
  <p>Mô phỏng tác động ngay sau một quyết định bằng engine hiện có; không phải dự báo kết quả cả ván.</p>
  <div className="premium-card__actions">{available.map(option=><button type="button" key={option.id} disabled={busy||!state.ready||!state.premium&&state.remaining===0} onClick={()=>{void preview(option.id)}}>Thử: {option.label}</button>)}</div>
  {message&&<p role="status" aria-live="polite">{message}</p>}
 </details>
}
