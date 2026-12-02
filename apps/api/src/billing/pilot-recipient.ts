import {createHash} from 'node:crypto'
import {readFileSync,statSync} from 'node:fs'
import {z} from 'zod'
import type {PilotConfig} from './pilot-config.ts'

// Deployment-owned approval artifact, never accepted from an API client, GET,
// redirect, account prefix or public checkout page. Schema validity is NOT proof
// of merchant ownership: the operator must review the underlying evidence or
// explicitly accept the unresolved mapping risk for this exact order only.
const bindingShape=z.object({
  projectRef:z.literal('whafkpoyjevhicmsfwtr'),channel:z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  orderCode:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),linkId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  primaryAccountNumber:z.string().regex(/^\d{5,64}$/),virtualAccountNumber:z.string().regex(/^[A-Za-z0-9]{5,64}$/),
  bin:z.literal('970422'),amountVnd:z.literal(29000),currency:z.literal('VND'),
  evidence:z.object({source:z.enum(['payos_merchant_order','payos_support_confirmation','owner_risk_accepted']),
    mappingStatus:z.enum(['MAPPING_VERIFIED','OWNER_RISK_ACCEPTED']),
    sha256:z.string().regex(/^[a-f0-9]{64}$/),reference:z.string().regex(/^[A-Za-z0-9_.:-]{3,128}$/),
    reviewedAt:z.iso.datetime({offset:true}),ownerApprovalReference:z.string().regex(/^[A-Za-z0-9_.:-]{3,128}$/)}).strict(),
}).strict().refine(b=>(b.evidence.source==='owner_risk_accepted')===(b.evidence.mappingStatus==='OWNER_RISK_ACCEPTED'))
export type PilotRecipientBinding=z.infer<typeof bindingShape>
type PrimaryRecipient={accountNumber:string;bin:string}
const refused=()=>new Error('Approved per-order recipient binding required')

export function parseRecipientBindings(raw:unknown,cfg:PilotConfig,primary:PrimaryRecipient):readonly PilotRecipientBinding[]{
  try{
    const values=z.array(bindingShape).max(2).parse(raw)
    const codes=new Set<number>(),links=new Set<string>(),accounts=new Set<string>()
    for(const b of values){
      if(b.projectRef!==cfg.projectRef||b.channel!==cfg.channel||b.primaryAccountNumber!==primary.accountNumber||b.bin!==primary.bin
        ||b.virtualAccountNumber===b.primaryAccountNumber||Date.parse(b.evidence.reviewedAt)>Date.now()
        ||codes.has(b.orderCode)||links.has(b.linkId)||accounts.has(b.virtualAccountNumber))throw refused()
      codes.add(b.orderCode);links.add(b.linkId);accounts.add(b.virtualAccountNumber)
    }
    return Object.freeze(values.map(b=>Object.freeze({...b,evidence:Object.freeze({...b.evidence})})))
  }catch{throw refused()}
}

export function loadRecipientBindings(env:NodeJS.ProcessEnv,cfg:PilotConfig,primary:PrimaryRecipient):readonly PilotRecipientBinding[]{
  const path=env.EXE_PILOT_RECIPIENT_BINDINGS_FILE,hash=env.EXE_PILOT_RECIPIENT_BINDINGS_SHA256
  if(path===undefined&&hash===undefined)return []
  try{
    if(!path||!hash||!/^[a-f0-9]{64}$/.test(hash)||statSync(path).size>32768)throw refused()
    const bytes=readFileSync(path)
    if(createHash('sha256').update(bytes).digest('hex')!==hash)throw refused()
    return parseRecipientBindings(JSON.parse(bytes.toString('utf8')),cfg,primary)
  }catch{throw refused()}
}

export function orderRecipientBinding(bindings:readonly PilotRecipientBinding[],orderCode:number,linkId:string){
  const related=bindings.filter(b=>b.orderCode===orderCode||b.linkId===linkId)
  if(!related.length)return undefined
  const exact=related.find(b=>b.orderCode===orderCode&&b.linkId===linkId)
  if(!exact||related.length!==1)throw refused()
  return exact
}

export function recipientMatches(accountNumber:string,virtualAccountNumber:string|undefined,primary:string,binding?:PilotRecipientBinding){
  if(!binding)return accountNumber===primary&&!virtualAccountNumber
  // Both observed provider shapes are supported only for an exact approved tuple.
  // If primary is reported, the per-order VA must also be explicitly present.
  if(accountNumber===primary)return virtualAccountNumber===binding.virtualAccountNumber
  return accountNumber===binding.virtualAccountNumber&&(!virtualAccountNumber||virtualAccountNumber===binding.virtualAccountNumber)
}
