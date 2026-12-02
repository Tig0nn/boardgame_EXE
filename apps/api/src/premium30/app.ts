import Fastify from 'fastify'
import {z} from 'zod'
import {createAuthenticator,type JwtAuthConfig} from '../auth.ts'
import {sendError} from '../errors.ts'
import type {Premium30Service} from './service.ts'
import {createGuestSessions} from './guest.ts'
import {prepareWhatIf} from './preview.ts'
declare module 'fastify'{interface FastifyRequest{billingOwner:string}}

/** Local signed-mock acceptance app. Not mounted by the existing live billing entrypoint. */
export function buildPremium30StagingApp(service:Premium30Service,auth:JwtAuthConfig,guestSecret?:Buffer){
 if(process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test'||auth.jwksUrl.hostname!=='127.0.0.1')throw Error('LOCAL_AUTH_ISSUER_REQUIRED')
 const app=Fastify({logger:false,bodyLimit:8192,requestTimeout:10000})
 const guests=guestSecret?createGuestSessions(guestSecret):undefined
 app.setErrorHandler((e,_req,reply)=>sendError(e,reply))
 app.addHook('onRequest',async(_req,reply)=>{reply.headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})})
 app.post('/v1/premium30/webhooks/payos',async req=>service.webhook(req.body))
 app.register(async api=>{
  api.decorateRequest('billingOwner','')
  const authenticate=createAuthenticator(auth)
  api.addHook('onRequest',async req=>{
   const guestRoute=['/v1/premium30/access','/v1/premium30/what-if/preview'].includes(req.url.split('?')[0])
   if(!req.headers.authorization&&guests&&guestRoute)return
   req.billingOwner=await authenticate(req.headers.authorization)
  })
  api.get('/products',async req=>service.products(req.billingOwner))
  api.get('/access',async(req,reply)=>{
   if(req.billingOwner)return service.access(req.billingOwner)
   const guest=guests!(req.headers.cookie);if(guest.cookie)reply.header('Set-Cookie',guest.cookie)
   return service.guestAccess(guest.id)
  })
  api.get('/orders',async req=>service.orders(req.billingOwner))
  api.get('/orders/:id',async req=>service.order(req.billingOwner,z.object({id:z.uuid()}).parse(req.params).id))
  api.post('/orders',async req=>{
   const input=z.object({sku:z.literal('exe_premium_30d')}).strict().parse(req.body)
   return service.create(req.billingOwner,z.uuid().parse(req.headers['idempotency-key']),input.sku)
  })
  api.post('/what-if/preview',{bodyLimit:1_000_000},async(req,reply)=>{
   const input=prepareWhatIf(req.body)
   if(!req.billingOwner){const guest=guests!(req.headers.cookie);if(guest.cookie)reply.header('Set-Cookie',guest.cookie);return {...await service.guestAccess(guest.id,input.requestId,input.fingerprint),result:input.result}}
   return {...await service.consumeWhatIf(req.billingOwner,input.requestId,input.fingerprint),result:input.result}
  })
  api.post('/chapters/authorize',async req=>{
   const input=z.object({chapter:z.enum(['chapter-4','chapter-5'])}).strict().parse(req.body)
   return service.authorizeChapter(req.billingOwner,input.chapter)
  })
 },{prefix:'/v1/premium30'})
 return app
}

// Integrate these wrappers at the actual simulation/chapter server boundary,
// never accept a client boolean as authorization. Pure engines remain unchanged.
export async function withPremium30WhatIf<T>(service:Premium30Service,owner:string,requestId:string,work:()=>Promise<T>){
 await service.consumeWhatIf(owner,requestId)
 return work()
}
export async function withPremium30Chapter<T>(service:Premium30Service,owner:string,chapter:'chapter-4'|'chapter-5',work:()=>Promise<T>){
 await service.authorizeChapter(owner,chapter)
 return work()
}
