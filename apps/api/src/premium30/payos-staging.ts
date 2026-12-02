import {PayOS} from '@payos/node'
import {z} from 'zod'
import {ApiError} from '../errors.ts'
import {legacyLinkId,legacyOrderCode,type Staging30Config} from './policy.ts'

export type Order30={id:string;sku:string;amountVnd:number;currency:'VND';orderCode:number;channel:string}
export type Proof30={orderCode:number;linkId:string;channel:string;amountVnd:number;currency:'VND';reference:string;currencyEvidence:'signed_webhook'}
export type Checkout30={linkId:string;checkoutUrl:string;accountNumber:string;bin:string}
export type Binding30={orderCode:number;linkId:string|null;amountVnd:number;currency:'VND';channel:string;checkoutVerified:boolean;checkoutAccount:string|null;checkoutBin:string|null}
export interface Provider30{channel:string;create(order:Order30):Promise<Checkout30>;verify(body:unknown,lookup:(code:number)=>Promise<Binding30>):Promise<Proof30>}
const bad=()=>new ApiError(400,'INVALID_PROVIDER_PROOF','Verified settlement required')
const identity={orderCode:z.number().int().min(7000000000000000).max(Number.MAX_SAFE_INTEGER),amount:z.number().int().positive(),currency:z.literal('VND'),paymentLinkId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),accountNumber:z.string(),virtualAccountNumber:z.string().nullable().optional(),bin:z.string().optional()}

/** Official pinned SDK, injected offline transport only. No live constructor or real provider URL. */
export class StagingPayOS30 implements Provider30{
 readonly channel:string
 private sdk:PayOS
 private recipient:{accountNumber:string;bin:string}
 private allowVa:boolean
 constructor(cfg:Staging30Config,credentials:{clientId:string;apiKey:string;checksumKey:string;accountNumber:string;bin:string},transport:typeof fetch){
  if(cfg.mode!=='mock'||cfg.channel!=='EXE_30D_LOCAL_SIGNED_MOCK'||process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test')throw Error('PREMIUM30_OFFLINE_ONLY')
  this.channel=cfg.channel;this.recipient=credentials;this.allowVa=cfg.allowSignedCheckoutVa
  this.sdk=new PayOS({...credentials,baseURL:'https://offline-premium30.invalid',maxRetries:0,timeout:4000,logLevel:'off',fetchOptions:{redirect:'error'},fetch:async(input,init)=>{
   if(new URL(String(input)).origin!=='https://offline-premium30.invalid')throw Error('EGRESS_REFUSED')
   return transport(input,init)
  }})
 }
 private beneficiary(p:z.infer<z.ZodObject<typeof identity>>,binding?:Binding30){
  if(p.orderCode===legacyOrderCode||p.paymentLinkId===legacyLinkId||p.bin!==undefined&&p.bin!==this.recipient.bin)throw bad()
  const primary=p.accountNumber===this.recipient.accountNumber
  if(primary&&(p.virtualAccountNumber==null||p.virtualAccountNumber===''))return
  // VA policy is explicitly enabled only in synthetic staging. Future live
  // use needs separate risk approval. Bind to the exact official signed-create
  // response persisted for this order/link; never trust a client/GET/prefix.
  const va=binding?.checkoutVerified&&binding.linkId===p.paymentLinkId&&binding.checkoutBin===this.recipient.bin?binding.checkoutAccount:null
  if(!this.allowVa||!va||va===this.recipient.accountNumber)throw bad()
  if(primary&&p.virtualAccountNumber===va)return
  if(p.accountNumber===va&&(p.virtualAccountNumber==null||p.virtualAccountNumber===''||p.virtualAccountNumber===va))return
  throw bad()
 }
 async create(order:Order30):Promise<Checkout30>{
  if(order.channel!==this.channel||order.sku!=='exe_premium_30d'||order.currency!=='VND'
   ||order.amountVnd!==29000||order.orderCode===legacyOrderCode)throw bad()
  const raw=await this.sdk.paymentRequests.create({orderCode:order.orderCode,amount:order.amountVnd,description:'EXE 30D TEST',returnUrl:'https://billing.example.test/return',cancelUrl:'https://billing.example.test/cancel'},{maxRetries:0})
  const p=z.object({...identity,bin:z.string(),status:z.literal('PENDING'),checkoutUrl:z.string().max(512)}).parse(raw)
  if(p.paymentLinkId===legacyLinkId||p.bin!==this.recipient.bin)throw bad()
  const observed=p.accountNumber===this.recipient.accountNumber?(p.virtualAccountNumber||p.accountNumber):p.accountNumber
  if(observed!==this.recipient.accountNumber&&(!this.allowVa||!/^[A-Za-z0-9]{5,64}$/.test(observed)))throw bad()
  if(p.accountNumber!==this.recipient.accountNumber&&p.virtualAccountNumber&&p.virtualAccountNumber!==p.accountNumber)throw bad()
  const url=new URL(p.checkoutUrl)
  if(p.orderCode!==order.orderCode||p.amount!==order.amountVnd||url.origin!=='https://pay.payos.vn'||url.pathname!=='/web/'+p.paymentLinkId||url.search||url.hash||url.username||url.password)throw bad()
  return {linkId:p.paymentLinkId,checkoutUrl:url.href,accountNumber:observed,bin:p.bin}
 }
 async verify(body:unknown,lookup:(code:number)=>Promise<Binding30>):Promise<Proof30>{
  try{
   const envelope=z.object({data:z.record(z.string(),z.unknown()),signature:z.string().regex(/^[a-f0-9]{64}$/i),success:z.boolean(),code:z.string(),desc:z.string()}).parse(body)
   // Do not normalize the payload before official SDK signature verification.
   const raw=await this.sdk.webhooks.verify(envelope as Parameters<PayOS['webhooks']['verify']>[0])
   const p=z.object({...identity,code:z.literal('00'),reference:z.string().min(1).max(128)}).parse(raw)
   const binding=await lookup(p.orderCode)
   if(binding.orderCode!==p.orderCode||binding.channel!==this.channel||binding.linkId&&binding.linkId!==p.paymentLinkId||binding.amountVnd!==p.amount||binding.currency!==p.currency)throw bad()
   this.beneficiary(p,binding)
   return {orderCode:p.orderCode,linkId:p.paymentLinkId,channel:this.channel,amountVnd:p.amount,currency:'VND',reference:p.reference,currencyEvidence:'signed_webhook'}
  }catch{throw bad()}
 }
}
