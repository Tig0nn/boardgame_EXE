import { useEffect, useRef, useState } from 'react'
import type { GameState } from '../../../src/game/types'
import type { EndgameReply } from '../../../src/pro/server/endgame-what-if'
import { saveGameLocally } from '../../../src/game/saved-game'
import { money } from '../../../src/game/format'
import { useOptionalAuth } from '../auth/authContext'
import { getCurrentAccessToken } from '../auth/supabaseClient'
import { getWhatIfQuota, type WhatIfQuota } from '../utils/proApi'

type Decision = { sequence:number;lap:number;turn:number;title:string;original:string;options:{id:string;label:string}[] }
async function request(body:object) {
 const token=await getCurrentAccessToken()
 const res=await fetch('/api/pro/what-if',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)})
 const value=await res.json()
 if(!res.ok||!value.ok)throw Error(value.error??'Chưa thể kết nối máy chủ. Thử lại với cùng lựa chọn.')
 return value
}
export function EndgameWhatIf({game}:{game:GameState}) {
 const auth=useOptionalAuth()
 return <Panel key={`${auth?.user?.id??'guest'}:${game.seed}`} game={game}/>
}
function Panel({game}:{game:GameState}) {
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [catalog,setCatalog]=useState<Decision[]>([]),[selected,setSelected]=useState(''),[option,setOption]=useState('')
 const [quota,setQuota]=useState<WhatIfQuota|null>(null),[result,setResult]=useState<EndgameReply|null>(null)
 const ids=useRef(new Map<string,string>()),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const log=()=>{let packed='';if(!saveGameLocally(game,{setItem:(_key,value)=>{packed=value}}))throw Error('Không thể đóng gói ván chơi.');return packed}
 async function load(){
  setOpen(true);setBusy(true);setError('')
  try{const [data,q]=await Promise.all([request({mode:'endgame',operation:'catalog',log:log()}),getWhatIfQuota()]);if(alive.current){setCatalog(data.catalog);setQuota(q)}}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Không thể tải lịch sử.')}
  finally{if(alive.current)setBusy(false)}
 }
 async function run(){
  const key=`${selected}:${option}`;let id=ids.current.get(key)
  if(!id){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(log()+key));const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');id=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20,32);ids.current.set(key,id)}
  setBusy(true);setError('');setResult(null)
  try{const data=await request({mode:'endgame',operation:'simulate',log:log(),sequence:Number(selected),optionId:option,requestId:id});if(alive.current){setResult(data.preview);setQuota(data.quota)}}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Mô phỏng chưa hoàn tất.')}
  finally{if(alive.current)setBusy(false)}
 }
 const decision=catalog.find(d=>String(d.sequence)===selected)
 const button={minHeight:48,width:'100%',borderRadius:12,padding:10,border:'1px solid #c4b5fd',background:'#f5f3ff',color:'#4c1d95',fontWeight:800,cursor:'pointer'} as const
 return <section style={{margin:'12px 0',textAlign:'left',color:'#1e293b',background:'#ffffff',lineHeight:1.5}}>
  <button type="button" style={button} onClick={()=>open?setOpen(false):void load()}>🔮 NẾU CHỌN KHÁC THÌ SAO?</button>
  {open&&<div style={{padding:10,border:'1px solid #ddd6fe',borderRadius:12,marginTop:8,fontSize:13}}>
   <p>Replay đến cuối vòng 4 với cùng thị trường và xúc xắc. Giữ các lựa chọn tiếp theo nếu còn hợp lệ. Ván gốc không thay đổi.</p>
   <p>{quota?(quota.premium?'Premium · Không giới hạn':`Free · ${quota.remaining}/2 lượt còn lại hôm nay (giờ Việt Nam)`):'Đang xác minh lượt...'}</p>
   <label>Quyết định trong lịch sử<select aria-label="Quyết định trong lịch sử" value={selected} disabled={busy} style={{width:'100%',minHeight:44}} onChange={e=>{setSelected(e.target.value);setOption('');setResult(null)}}>
    <option value="">Chọn quyết định</option>{catalog.map(d=><option key={d.sequence} value={d.sequence}>Vòng {d.lap} · Lượt {d.turn} · {d.title} · {d.original}</option>)}
   </select></label>
   {decision&&<label>Phương án thay thế<select aria-label="Phương án thay thế" value={option} disabled={busy} style={{width:'100%',minHeight:44,marginTop:8}} onChange={e=>{setOption(e.target.value);setResult(null)}}><option value="">Chọn phương án</option>{decision.options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
   <button type="button" style={{...button,marginTop:8}} disabled={busy||!option||!quota||(!quota.premium&&quota.remaining===0)} onClick={()=>void run()}>{busy?'Đang kiểm chứng replay…':'Chạy mô phỏng'}</button>
   {error&&<p role="alert">{error}</p>}
   {!busy&&!catalog.length&&!error&&<p>Ván này không có lựa chọn thay thế được hỗ trợ.</p>}
   {result&&<div role="status"><h3>So sánh cuối 4 vòng</h3><table style={{width:'100%',fontSize:12,color:'#1e293b'}}><thead><tr><th>Chỉ số</th><th>Ván thật</th><th>Giả lập</th></tr></thead><tbody>
    {([['Tiền mặt','cash'],['Tài sản ròng','totalWorth'],['Nợ','debt'],['Nghĩa vụ','obligations']] as const).map(([label,key])=><tr key={key}><th>{label}</th><td>{money(result.actual[key])}</td><td>{money(result.alternative[key])}</td></tr>)}
    <tr><th>Mục tiêu</th><td>{result.actual.won?'Đạt':'Chưa đạt'}</td><td>{result.alternative.won?'Đạt':'Chưa đạt'}</td></tr></tbody></table>
    <h3>🦊 Cáo giải thích</h3><p>{result.explanation}</p></div>}
   <button type="button" style={{...button,marginTop:8}} onClick={()=>setOpen(false)}>Đóng What-if</button>
  </div>}
 </section>
}
