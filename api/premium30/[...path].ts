import type {IncomingMessage,ServerResponse} from 'node:http'
const origin='https://exe-premium-billing-api.onrender.com'
const allowed=(method:string,path:string)=>method==='GET'&&/^(access|products|orders(?:\/[a-f0-9-]{36})?)$/.test(path)
 ||method==='POST'&&/^(orders|what-if\/preview|chapters\/authorize)$/.test(path)

/** First-party proxy: fixed upstream, no redirects, no client-selected URL or credentials. */
export default async function handler(req:IncomingMessage&{body?:unknown},res:ServerResponse){
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Type','application/json')
 if(process.env.EXE_PREMIUM30_WEB_ENABLED!=='1'){res.statusCode=503;res.end(JSON.stringify({error:{code:'PREMIUM30_NOT_RELEASED'}}));return}
 const path=new URL(req.url??'','https://web.invalid').pathname.replace(/^\/api\/premium30\//,'')
 if(!allowed(req.method??'',path)){res.statusCode=404;res.end();return}
 const headers:Record<string,string>={accept:'application/json'}
 if(typeof req.headers.authorization==='string')headers.authorization=req.headers.authorization
 const guest=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('exe_p30_guest='))
 if(guest)headers.cookie=guest
 if(typeof req.headers['idempotency-key']==='string')headers['idempotency-key']=req.headers['idempotency-key']
 let body:string|undefined
 if(req.method==='POST'){
  headers['content-type']='application/json';body=typeof req.body==='string'?req.body:JSON.stringify(req.body??{})
  if(Buffer.byteLength(body)>(path==='what-if/preview'?1_000_000:8192)){res.statusCode=413;res.end();return}
 }
 try{
  const upstream=await fetch(origin+'/v1/premium30/'+path,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(15000)})
  res.statusCode=upstream.status;res.setHeader('Content-Type','application/json')
  for(const cookie of upstream.headers.getSetCookie())if(cookie.startsWith('exe_p30_guest='))res.setHeader('Set-Cookie',cookie)
  const text=await upstream.text()
  if(Buffer.byteLength(text)>65536)throw Error('UPSTREAM_RESPONSE_TOO_LARGE')
  res.end(text)
 }catch{res.statusCode=503;res.end(JSON.stringify({error:{code:'PREMIUM30_UNAVAILABLE'}}))}
}
