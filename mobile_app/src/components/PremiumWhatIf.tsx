import {useEffect,useRef,useState} from 'react'
import type {GameState,Option} from '../../../src/game/types'
import {serializeLog} from '../../../src/game/log'
import {money} from '../../../src/game/format'
import {canChoose} from '../../../src/game/engine'
import {useOptionalAuth} from '../auth/authContext'
import {getWhatIfQuota,previewWhatIf,type WhatIfQuota} from '../utils/proApi'

/** Selectively reused from PR #24: immediate canonical preview, no save mutation. */
export function PremiumWhatIf(props:{game:GameState;options:Option[]}) {
 const auth=useOptionalAuth()
 return <AccountWhatIf key={auth?.user?.id??'guest'} {...props}/>
}
function AccountWhatIf({game,options}:{game:GameState;options:Option[]}) {
 const [quota,setQuota]=useState<WhatIfQuota|null>(null)
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const keys=useRef(new Map<string,string>()),latest=useRef(game),mounted=useRef(true)
 useEffect(()=>{latest.current=game},[game])
 useEffect(()=>{mounted.current=true;let active=true;void getWhatIfQuota().then(q=>{if(active)setQuota(q)}).catch(()=>{});return()=>{active=false;mounted.current=false}},[])
 const available=options.filter(option=>canChoose(game,option.id))
 if(available.length<2)return null
 async function preview(optionId:string){
  if(busy)return
  const source=game,key=[source.seed,source.turn,source.eventId,source.log.length,optionId].join(':')
  let requestId=keys.current.get(key);if(!requestId){requestId=crypto.randomUUID();keys.current.set(key,requestId)}
  setBusy(true);setMessage('')
  try {
   const res=await previewWhatIf(requestId,serializeLog(source),optionId)
   if(latest.current!==source||!mounted.current)return
   setQuota(res.quota)
   setMessage(`Thay đổi ngay sau lựa chọn: tiền mặt ${money(res.preview.cashDelta)}, nợ ${money(res.preview.debtDelta)}, nghĩa vụ ${money(res.preview.obligationsDelta)}. Ván hiện tại không thay đổi.`)
  }catch{if(latest.current===source&&mounted.current){setMessage('Chưa thể chạy What-if. Kiểm tra kết nối hoặc lượt còn lại.');void getWhatIfQuota().then(q=>{if(mounted.current)setQuota(q)}).catch(()=>{})}}
  finally{setBusy(false)}
 }
 return <details><summary>What-if · {quota?(quota.premium?'Premium · Không giới hạn':`Free · ${quota.remaining} lượt còn lại hôm nay`):'Chưa xác minh lượt'}</summary>
  <p>Mô phỏng tác động ngay sau quyết định; không dự báo kết quả cả ván.</p>
  {available.map(o=><button key={o.id} type="button" disabled={busy||!quota||!quota.premium&&quota.remaining===0} onClick={()=>void preview(o.id)}>Thử: {o.label}</button>)}
  {message&&<p role="status">{message}</p>}
 </details>
}
