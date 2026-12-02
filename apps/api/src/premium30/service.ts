import {createHash,randomUUID} from 'node:crypto'
import type {Pool,PoolClient} from 'pg'
import {z} from 'zod'
import {ApiError} from '../errors.ts'
import {accessAt,vietnamDay,skuInput,type Staging30Config} from './policy.ts'
import type {Provider30,Order30} from './payos-staging.ts'

type Row30={id:string;user_id:string;sku:string;amount_vnd:number;currency:'VND';order_code:string;channel:string;status:string;link_id:string|null;checkout_url:string|null;checkout_account:string|null;checkout_bin:string|null;checkout_verified:boolean}
type Settings={channel:string;purchases_enabled:boolean;attempts_used:number;next_order_code:string}
const unavailable=()=>new ApiError(503,'PREMIUM30_UNAVAILABLE','Premium unavailable; preserve the existing request')
const missing=()=>new ApiError(404,'ORDER_NOT_FOUND','Order not found')

/** Separate schema and roles. The legacy pilot service/ledger is never queried or written. */
export class Premium30Service{
 private reader:Pool;private writer:Pool;private cfg:Staging30Config;private provider:Provider30;private clock?:()=>Date
 constructor(reader:Pool,writer:Pool,cfg:Staging30Config,provider:Provider30,clock?:()=>Date){
  if(cfg.mode!=='mock'||provider.channel!==cfg.channel||process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test')throw Error('PREMIUM30_LOCAL_STAGING_ONLY')
  this.reader=reader;this.writer=writer;this.cfg=cfg;this.provider=provider;this.clock=clock
 }
 private async tx<T>(kind:'api'|'fulfillment',work:(c:PoolClient)=>Promise<T>,owner?:string){
  if(owner)z.uuid().parse(owner)
  const pool=kind==='api'?this.reader:this.writer
  // Docker port publishing changes the server's internal IP. Check the actual
  // configured client endpoint, then the authenticated role/database identity.
  const endpoint=new URL(pool.options.connectionString??'')
  if(endpoint.hostname!=='127.0.0.1'||endpoint.href!==new URL(this.cfg.databaseUrl).href)throw unavailable()
  const c=await pool.connect()
  try{
   const identity=(await c.query<{role:string;db:string}>('SELECT current_user role,current_database() db')).rows[0]
   if(identity.role!=='exe_p30_'+kind||identity.db!==new URL(this.cfg.databaseUrl).pathname.slice(1))throw unavailable()
   await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='2s';SET LOCAL statement_timeout='5s';SET LOCAL timezone='UTC'")
   if(owner)await c.query("SELECT set_config('exe.billing_owner',$1,true)",[owner])
   const value=await work(c);await c.query('COMMIT');return value
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 private async now(c:PoolClient){return this.clock?new Date(this.clock()):(await c.query<{now:Date}>('SELECT statement_timestamp() now')).rows[0].now}
 private async settings(c:PoolClient){
  const s=(await c.query<Settings>('SELECT * FROM premium30.settings WHERE id=true')).rows[0]
  if(!s||s.channel!==this.cfg.channel)throw unavailable()
  return s
 }
 private async rights(c:PoolClient,owner:string,now:Date){
  const grants=await c.query<{starts_at:Date;expires_at:Date;revoked_at:Date|null}>('SELECT starts_at,expires_at,revoked_at FROM premium30.entitlements WHERE user_id=$1',[owner])
  return accessAt(grants.rows.map(g=>({startsAt:g.starts_at,expiresAt:g.expires_at,revoked:!!g.revoked_at})),now)
 }
 private dto(o:Row30){return {id:o.id,sku:o.sku,amountVnd:o.amount_vnd,currency:o.currency,orderCode:Number(o.order_code),status:o.status,checkoutUrl:o.status==='pending'?o.checkout_url:null,environment:'local-staging'}}
 async access(owner:string){return this.tx('api',async c=>{
  const now=await this.now(c),day=vietnamDay(now),rights=await this.rights(c,owner,now)
  const used=Number((await c.query<{n:string}>('SELECT count(*) n FROM premium30.whatif_usage WHERE user_id=$1 AND day=$2 AND charged',[owner,day])).rows[0].n)
  return {...rights,remaining:rights.premium?null:Math.max(0,2-used),day,serverTime:now.toISOString()}
 },owner)}
 async orders(owner:string){return this.tx('api',async c=>({orders:(await c.query<Row30>('SELECT * FROM premium30.orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',[owner])).rows.map(o=>this.dto(o))}),owner)}
 async guestAccess(guest:string,requestId?:string,fingerprint='unscoped'){
  z.uuid().parse(guest);if(requestId)z.uuid().parse(requestId)
  return this.tx('api',async c=>{
   await c.query("SELECT set_config('exe.billing_guest',$1,true)",[guest])
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended('p30-guest:'||$1,0))",[guest])
   const now=await this.now(c),day=vietnamDay(now)
   const prior=requestId?(await c.query<{day:string;fingerprint:string}>('SELECT day::text,fingerprint FROM premium30.guest_usage WHERE guest_id=$1 AND request_id=$2',[guest,requestId])).rows[0]:undefined
   if(prior&&prior.fingerprint!==fingerprint)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Request content changed')
   if(prior&&prior.day!==day)throw new ApiError(409,'REQUEST_ACCESS_EXPIRED','Use a fresh request')
   let used=Number((await c.query<{n:string}>('SELECT count(*) n FROM premium30.guest_usage WHERE guest_id=$1 AND day=$2',[guest,day])).rows[0].n)
   if(requestId&&!prior){
    if(used>=2)throw new ApiError(429,'WHATIF_DAILY_LIMIT','Free: 2 What-if requests per Vietnam day')
    await c.query('INSERT INTO premium30.guest_usage(guest_id,request_id,day,fingerprint) VALUES($1,$2,$3,$4)',[guest,requestId,day,fingerprint]);used++
   }
   return {...accessAt([],now),remaining:Math.max(0,2-used),day,serverTime:now.toISOString(),...(requestId?{authorized:true,requestId,duplicate:!!prior}:{})}
  })
 }
 async products(owner:string){return this.tx('fulfillment',async c=>{
  const s=await this.settings(c),buyer=(await c.query('SELECT slot FROM premium30.buyers WHERE user_id=$1',[owner])).rowCount
  const products=(await c.query<{sku:string;amount_vnd:number;purpose:string}>('SELECT sku,amount_vnd,purpose FROM premium30.products ORDER BY sku')).rows
  return {environment:'local-staging',products:products.map(p=>({sku:p.sku,amountVnd:p.amount_vnd,currency:'VND',durationDays:30,autoRenew:false,purpose:p.purpose,
   purchasable:this.cfg.allowPurchases&&s.purchases_enabled&&!!buyer&&s.attempts_used<1}))}
 },owner)}
 async order(owner:string,id:string){z.uuid().parse(id);return this.tx('api',async c=>{
  const row=(await c.query<Row30>('SELECT * FROM premium30.orders WHERE id=$1 AND user_id=$2',[id,owner])).rows[0]
  if(!row)throw missing();return this.dto(row)
 },owner)}
 async create(owner:string,key:string,sku:string){
  z.uuid().parse(key);skuInput.parse(sku)
  const claim=await this.tx('fulfillment',async c=>{
   await c.query('SELECT id FROM premium30.settings FOR UPDATE');const s=await this.settings(c)
   const prior=(await c.query<Row30>('SELECT * FROM premium30.orders WHERE user_id=$1 AND idempotency_key=$2',[owner,key])).rows[0]
   if(prior){if(prior.sku!==sku)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Restore the original order');return {row:prior,fresh:false}}
   if((await this.rights(c,owner,await this.now(c))).premium)throw new ApiError(409,'ALREADY_PREMIUM','No automatic renewal')
   if((await c.query('SELECT id FROM premium30.orders WHERE user_id=$1 AND status IN (\'creating\',\'pending\',\'review\')',[owner])).rowCount)throw new ApiError(409,'ORDER_PENDING','Restore the existing order')
   if(!(await c.query('SELECT slot FROM premium30.buyers WHERE user_id=$1',[owner])).rowCount)throw new ApiError(403,'PILOT_ALLOWLIST_REQUIRED','Purchase not admitted')
   if(!this.cfg.allowPurchases||!s.purchases_enabled)throw new ApiError(503,'PURCHASES_PAUSED','Purchases OFF')
   if(s.attempts_used>=1)throw new ApiError(409,'PILOT_CAP_REACHED','Fresh pilot attempt exhausted')
   const p=(await c.query<{amount_vnd:number;currency:string}>('SELECT * FROM premium30.products WHERE sku=$1',[sku])).rows[0]
   if(!p)throw unavailable()
   const row=(await c.query<Row30>("INSERT INTO premium30.orders(id,user_id,sku,amount_vnd,currency,order_code,channel,idempotency_key,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'creating') RETURNING *",[randomUUID(),owner,sku,p.amount_vnd,p.currency,s.next_order_code,s.channel,key])).rows[0]
   await c.query('UPDATE premium30.settings SET attempts_used=attempts_used+1,next_order_code=next_order_code+1 WHERE id=true')
   return {row,fresh:true}
  },owner)
  if(claim.fresh){
   const o=claim.row
   try{
    const checkout=await this.provider.create({id:o.id,sku:o.sku,amountVnd:o.amount_vnd,currency:o.currency,orderCode:Number(o.order_code),channel:o.channel} satisfies Order30)
    await this.tx('fulfillment',async c=>{await c.query("UPDATE premium30.orders SET status='pending',link_id=$2,checkout_url=$3,checkout_account=$4,checkout_bin=$5,checkout_verified=true WHERE id=$1 AND status='creating'",[o.id,checkout.linkId,checkout.checkoutUrl,checkout.accountNumber,checkout.bin])})
   }catch{ /* Ambiguous create remains durable. Never retry provider POST or invent a proof. */ }
  }
  return this.order(owner,claim.row.id)
 }
 async webhook(body:unknown){
  const proof=await this.provider.verify(body,code=>this.tx('fulfillment',async c=>{
   const o=(await c.query<Row30>('SELECT * FROM premium30.orders WHERE order_code=$1 AND channel=$2',[code,this.cfg.channel])).rows[0]
   if(!o)throw missing()
   return {orderCode:Number(o.order_code),linkId:o.link_id,amountVnd:o.amount_vnd,currency:o.currency,channel:o.channel,checkoutVerified:o.checkout_verified,checkoutAccount:o.checkout_account,checkoutBin:o.checkout_bin}
  }))
  if(proof.channel!==this.cfg.channel||proof.currencyEvidence!=='signed_webhook')throw new ApiError(400,'INVALID_PROVIDER_PROOF','Signed VND proof required')
  const key=proof.channel+':'+proof.reference,hash=createHash('sha256').update(JSON.stringify(proof)).digest('hex')
  return this.tx('fulfillment',async c=>{
   await this.settings(c)
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended('p30-settlement',0))")
   const prior=(await c.query<{proof_hash:string}>('SELECT proof_hash FROM premium30.inbox WHERE event_key=$1',[key])).rows[0]
   if(prior){if(prior.proof_hash!==hash)throw new ApiError(409,'PROOF_CONFLICT','Conflicting proof');return {accepted:true,duplicate:true}}
   const o=(await c.query<Row30>('SELECT * FROM premium30.orders WHERE order_code=$1 AND channel=$2 FOR UPDATE',[proof.orderCode,proof.channel])).rows[0]
   if(!o||o.link_id&&o.link_id!==proof.linkId||o.amount_vnd!==proof.amountVnd||o.currency!==proof.currency)throw new ApiError(400,'INVALID_PROVIDER_PROOF','Order binding mismatch')
   // A second transaction reference for an already paid order must not extend rights.
   if(o.status==='paid')throw new ApiError(409,'ORDER_ALREADY_SETTLED','No second fulfillment')
   if(o.status==='review')throw new ApiError(409,'ORDER_REVIEW','Order under review')
   const start=await this.now(c),end=new Date(+start+720*3600000)
   await c.query('INSERT INTO premium30.inbox(event_key,proof_hash,order_code,link_id,channel,amount_vnd,currency,currency_evidence) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[key,hash,proof.orderCode,proof.linkId,proof.channel,proof.amountVnd,proof.currency,proof.currencyEvidence])
   await c.query("UPDATE premium30.orders SET status='paid',link_id=$2,fulfilled_at=$3 WHERE id=$1",[o.id,proof.linkId,start])
   await c.query('INSERT INTO premium30.receipts(order_id,event_key) VALUES($1,$2)',[o.id,key])
   await c.query('INSERT INTO premium30.entitlements(order_id,user_id,sku,starts_at,expires_at) VALUES($1,$2,$3,$4,$5)',[o.id,o.user_id,o.sku,start,end])
   return {accepted:true,duplicate:false}
  })
 }
 async authorizeChapter(owner:string,chapter:'chapter-4'|'chapter-5'){
  const access=await this.access(owner)
  if(!access.chapters[chapter])throw new ApiError(403,'PREMIUM_REQUIRED','Active 30-day Premium required')
  return {authorized:true,chapter,expiresAt:access.expiresAt}
 }
 /** One accepted simulation request counts once. No game input/result is stored in billing. */
 async consumeWhatIf(owner:string,requestId:string,fingerprint='unscoped'){
  z.uuid().parse(requestId)
  return this.tx('api',async c=>{
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended('p30-whatif:'||$1,0))",[owner])
   const now=await this.now(c),day=vietnamDay(now),rights=await this.rights(c,owner,now)
   const prior=(await c.query<{day:string;charged:boolean;fingerprint:string}>('SELECT day::text,charged,fingerprint FROM premium30.whatif_usage WHERE user_id=$1 AND request_id=$2',[owner,requestId])).rows[0]
   if(prior&&prior.fingerprint!==fingerprint)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Request content changed')
   if(prior&&(prior.day!==day||!prior.charged&&!rights.premium))throw new ApiError(409,'REQUEST_ACCESS_EXPIRED','Use a fresh analysis request after access/day changed')
   const used=Number((await c.query<{n:string}>('SELECT count(*) n FROM premium30.whatif_usage WHERE user_id=$1 AND day=$2 AND charged',[owner,day])).rows[0].n)
   if(!prior&&!rights.premium&&used>=2)throw new ApiError(429,'WHATIF_DAILY_LIMIT','Free: 2 accepted What-if requests per Vietnam day')
   if(!prior)await c.query('INSERT INTO premium30.whatif_usage(user_id,request_id,day,charged,fingerprint) VALUES($1,$2,$3,$4,$5)',[owner,requestId,day,!rights.premium,fingerprint])
   return {authorized:true,requestId,premium:rights.premium,remaining:rights.premium?null:2-used-(!prior?1:0),day,duplicate:!!prior}
  },owner)
 }
}
