import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {ApiError} from '../errors.ts'
const cookieName='exe_p30_guest'
/** Signed opaque cookie; no guest Auth user, editable quota, email or fingerprint. */
export function createGuestSessions(secret:Buffer){
 if(secret.length<32)throw Error('GUEST_SECRET_REQUIRED')
 const mac=(v:string)=>createHmac('sha256',secret).update(v).digest('base64url')
 return (header:string|undefined)=>{
  const value=header?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  if(value){
   const [id,expiry,signature,...extra]=value.split('.'),payload=id+'.'+expiry,expected=mac(payload)
   if(extra.length||!id?.match(/^[a-f0-9-]{36}$/)||!/^\d{10}$/.test(expiry??'')||Number(expiry)<=Date.now()/1000||!signature||signature.length!==expected.length||!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))throw new ApiError(403,'GUEST_SESSION_INVALID','Guest session invalid')
   return {id,cookie:null}
  }
  const id=randomUUID(),expiry=Math.floor(Date.now()/1000)+30*86400,payload=id+'.'+expiry
  return {id,cookie:`${cookieName}=${payload}.${mac(payload)}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`}
 }
}
