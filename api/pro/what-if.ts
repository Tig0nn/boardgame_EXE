import type { IncomingMessage, ServerResponse } from 'node:http'
import { getProServerConfig, isSupabaseServerConfigured } from '../../src/pro/server/config.ts'
import { SupabaseProOrderStore, verifySupabaseUserToken } from '../../src/pro/server/supabase.ts'
import { createGuestSessions } from '../../src/pro/server/guest.ts'
import { prepareEndgameWhatIf } from '../../src/pro/server/endgame-what-if.ts'
import { EndgameRejected } from '../../mobile_app/src/game/endgame-whatif-contract.ts'
import { prepareWhatIf } from '../../src/pro/server/what-if.ts'
import { extractBearerToken, parseJsonObject, readRequestBody, sendProJson } from '../../src/pro/server/http.ts'

export default async function handler(req: IncomingMessage & {body?:unknown}, res:ServerResponse):Promise<void> {
 if(req.method!=='GET' && req.method!=='POST'){res.statusCode=405;res.end();return}
 const config=getProServerConfig()
 if(!isSupabaseServerConfigured(config)){sendProJson(res,{status:503,body:{ok:false,error:'Quota chưa được cấu hình.'}});return}
 let stage:'auth'|'guest'|'input'|'rpc'='auth'
 try {
  const token=extractBearerToken(req)
  const user=token?await verifySupabaseUserToken(token,config):null
  if(token&&!user){sendProJson(res,{status:401,body:{ok:false,error:'Phiên đăng nhập hết hạn.'}});return}
  let subject:string
  if(user) subject='user:'+user.id
  else {
   stage='guest'
   const guest=createGuestSessions(Buffer.from(config.guestSecret??''))(req.headers.cookie)
   if(guest.cookie)res.setHeader('Set-Cookie',guest.cookie)
   subject='guest:'+guest.id
  }
  stage='input'
  const input=req.method==='POST'?parseJsonObject(await readRequestBody(req, 4_000_000)):null
  const endgame=input?.mode==='endgame'?await prepareEndgameWhatIf(input):null
  if(endgame?.catalog){sendProJson(res,{status:200,body:{ok:true,catalog:endgame.catalog}});return}
  const prepared=endgame??(input?prepareWhatIf(input):null)
  const store=new SupabaseProOrderStore(config.supabaseUrl,config.supabaseServiceRoleKey)
  stage='rpc'
  const quota=await store.rpc<{allowed:boolean;premium:boolean;remaining:number|null;day:string}>('pro_whatif_quota',{
   p_subject:subject,p_request:prepared?.requestId??null,p_fingerprint:prepared?.fingerprint??null,
  })
  sendProJson(res,{status:quota.allowed?200:429,body:{ok:quota.allowed,quota,...(prepared&&quota.allowed?{preview:prepared.result}:{}),...(!quota.allowed?{error:'Đã dùng hết 2 lượt What-if hôm nay.'}:{})}})
 } catch(err) {
  // Never log the exception, upstream body, environment, token or cookie.
  if(err instanceof EndgameRejected){sendProJson(res,{status:422,body:{ok:false,code:err.message,error:'Không thể giữ nguyên các quyết định tiếp theo cho phương án này. Chọn quyết định khác; chưa trừ lượt.'}});return}
  const message=err instanceof Error?err.message:''
  const known=['GUEST_SECRET_REQUIRED','GUEST_SESSION_INVALID','WHATIF_INPUT_INVALID']
  const http=stage==='rpc'?/^Supabase RPC refused: ([45]\d{2})$/.exec(message):null
  const code=known.includes(message)?message:http?`RPC_HTTP_${http[1]}`:stage==='rpc'?'RPC_REQUEST_FAILED':'RUNTIME_FAILURE'
  const invalid=['WHATIF_INPUT_INVALID','GUEST_SESSION_INVALID'].includes(code)
  console.error('[pro/what-if]',{stage,code})
  sendProJson(res,{status:invalid?400:503,body:{ok:false,stage,code,error:invalid?'Yêu cầu What-if không hợp lệ.':'Chưa xác minh được quota. Ván chơi vẫn giữ nguyên.'}})
 }
}
