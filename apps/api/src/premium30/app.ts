import Fastify from 'fastify'
import {z} from 'zod'
import {createAuthenticator,type JwtAuthConfig} from '../auth.ts'
import {sendError} from '../errors.ts'
import type {Premium30Service} from './service.ts'

/** Local signed-mock acceptance app. Not mounted by the existing live billing entrypoint. */
export function buildPremium30StagingApp(service:Premium30Service,auth:JwtAuthConfig){
 if(process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test'||auth.jwksUrl.hostname!=='127.0.0.1')throw Error('LOCAL_AUTH_ISSUER_REQUIRED')
 const app=Fastify({logger:false,bodyLimit:8192,requestTimeout:10000})
 app.setErrorHandler((e,_req,reply)=>sendError(e,reply))
 app.addHook('onRequest',async(_req,reply)=>{reply.headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})})
 app.post('/v1/premium30/webhooks/payos',async req=>service.webhook(req.body))
 app.register(async api=>{
  api.decorateRequest('billingOwner','')
  const authenticate=createAuthenticator(auth)
  api.addHook('onRequest',async req=>{req.billingOwner=await authenticate(req.headers.authorization)})
  api.get('/products',async req=>service.products(req.billingOwner))
  api.get('/access',async req=>service.access(req.billingOwner))
  api.get('/orders/:id',async req=>service.order(req.billingOwner,z.object({id:z.uuid()}).parse(req.params).id))
  api.post('/orders',async req=>{
   const input=z.object({sku:z.literal('exe_premium_30d')}).strict().parse(req.body)
   return service.create(req.billingOwner,z.uuid().parse(req.headers['idempotency-key']),input.sku)
  })
  api.post('/what-if/authorize',async req=>{
   const input=z.object({requestId:z.uuid()}).strict().parse(req.body)
   return service.consumeWhatIf(req.billingOwner,input.requestId)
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
