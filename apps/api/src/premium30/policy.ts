import {z} from 'zod'

const base={currency:'VND' as const,durationDays:30,autoRenew:false,features:['what_if_unlimited','chapter_4','chapter_5'] as const}
export const premium30Product=Object.freeze({...base,sku:'exe_premium_30d',amountVnd:29000,purpose:'retail'})
export const legacyOrderCode=202612020107431
export const legacyLinkId='40bea3189f4c448e951e4e42bdb4ad0b'
export type Grant={startsAt:Date;expiresAt:Date;revoked:boolean}
export function accessAt(grants:Grant[],now:Date){
 const active=grants.filter(g=>!g.revoked&&g.startsAt<=now&&now<g.expiresAt)
 const premium=active.length>0
 return {premium,expiresAt:active.length?new Date(Math.max(...active.map(g=>+g.expiresAt))).toISOString():null,
  freeWhatIfPerDay:2,whatIfLimit:premium?null:2,chapters:{'chapter-4':premium,'chapter-5':premium},autoRenew:false}
}
export function vietnamDay(now:Date){return new Date(+now+7*3600000).toISOString().slice(0,10)}
export type Staging30Config={mode:'mock';databaseUrl:string;allowPurchases:boolean;allowSignedCheckoutVa:boolean;channel:'EXE_30D_LOCAL_SIGNED_MOCK'}
/** No live profile exists in this local candidate. Cloud activation needs separate approval/source review. */
export function readPremium30StagingConfig(env:NodeJS.ProcessEnv):Staging30Config|null{
 if((env.EXE_PREMIUM30_MODE??'disabled')==='disabled')return null
 if(env.EXE_PREMIUM30_MODE!=='mock'||env.NODE_ENV!=='test'||env.EXE_ENV!=='local-billing-test')throw Error('PREMIUM30_LOCAL_STAGING_ONLY')
 const u=new URL(env.EXE_PREMIUM30_DATABASE_URL??'')
 if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||!/^\/exe_p30_[a-z0-9_]+$/.test(u.pathname)||u.password||u.search)throw Error('PREMIUM30_DISPOSABLE_DB_REQUIRED')
 return {mode:'mock',databaseUrl:u.href,allowPurchases:env.EXE_PREMIUM30_PURCHASES==='1',allowSignedCheckoutVa:env.EXE_PREMIUM30_SIGNED_VA==='1',channel:'EXE_30D_LOCAL_SIGNED_MOCK'}
}
export const skuInput=z.literal('exe_premium_30d')
