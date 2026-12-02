import type {FastifyInstance} from 'fastify'
import {readFile,realpath} from 'node:fs/promises'
import {resolve,sep} from 'node:path'
import type {PilotConfig} from './pilot-config.ts'

/** Optional same-origin checkout shell; no CORS broadening or gameplay routes. */
export async function registerPilotWeb(app:FastifyInstance,cfg:PilotConfig,directory:string){
  const root=await realpath(directory),index=await readFile(resolve(root,'index.html'),'utf8')
  const csp=`default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://${cfg.projectRef}.supabase.co; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
  app.get('/billing/',async(_req,reply)=>reply.header('Content-Security-Policy',csp).type('text/html').send(index))
  app.get('/billing/assets/:file',async(req,reply)=>{
    const file=(req.params as {file:string}).file
    if(!/^[A-Za-z0-9_-]+\.(js|css)$/.test(file))return reply.code(404).send()
    try{
      const path=await realpath(resolve(root,'assets',file))
      if(!path.startsWith(root+sep))return reply.code(404).send()
      const bytes=await readFile(path)
      return reply.header('Content-Security-Policy',csp).type(file.endsWith('.js')?'application/javascript':'text/css').send(bytes)
    }catch{return reply.code(404).send()}
  })
}
