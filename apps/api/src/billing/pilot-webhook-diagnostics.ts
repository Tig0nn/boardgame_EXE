import {WebhookError} from '@payos/node'
import type {ZodError} from 'zod'
import {ApiError} from '../errors.ts'
import type {PilotRecipientBinding} from './pilot-recipient.ts'

type RejectionCode='SIGNATURE_INVALID'|'SCHEMA_MISMATCH'|'RECIPIENT_MISMATCH'|'BINDING_MISMATCH'|'BIN_MISMATCH'|'VERIFICATION_UNAVAILABLE'|'VERIFICATION_ERROR'
type RejectionStage='envelope'|'sdk_shape'|'signature'|'settlement_schema'|'binding'|'recipient'|'bin'|'verification'
const fields=['data','signature','code','desc','success','orderCode','amount','description','accountNumber','reference','transactionDateTime','currency','paymentLinkId','virtualAccountNumber','virtualAccountName','bin','counterAccountBankId','counterAccountBankName','counterAccountName','counterAccountNumber'] as const
type Field=typeof fields[number]
const beneficiaryFields=['accountNumberMatchesPrimary','accountNumberMatchesApprovedVa','virtualAccountNumberMatchesApprovedVa','virtualAccountNumberIsMissing','virtualAccountNumberIsNull','virtualAccountNumberIsEmpty','virtualAccountNumberIsNonempty','rejectedPrimaryWithoutApprovedVa','rejectedApprovedVaWithConflictingVa','rejectedUnrecognizedAccount'] as const
type BeneficiaryFlags=Readonly<Record<typeof beneficiaryFields[number],boolean>>

/** Called only after signature/schema/binding verification, on guard rejection.
 * Scope is deliberately the single paid order; never logs identifiers or values. */
export function paidOrderBeneficiaryFlags(p:{orderCode:number;paymentLinkId:string;accountNumber:string;virtualAccountNumber?:string|null},projectRef:string,channel:string,primary:string,binding?:PilotRecipientBinding):BeneficiaryFlags|undefined{
  if(projectRef!=='whafkpoyjevhicmsfwtr'||channel!=='EXE_Premium_Lifetime'
    ||p.orderCode!==202612020107431||p.paymentLinkId!=='40bea3189f4c448e951e4e42bdb4ad0b'
    ||!binding||binding.projectRef!==projectRef||binding.channel!==channel||binding.orderCode!==p.orderCode||binding.linkId!==p.paymentLinkId
    ||binding.primaryAccountNumber!==primary||binding.bin!=='970422'||binding.amountVnd!==29000||binding.currency!=='VND')return undefined
  const accountNumberMatchesPrimary=p.accountNumber===primary,accountNumberMatchesApprovedVa=p.accountNumber===binding.virtualAccountNumber
  const virtualAccountNumberMatchesApprovedVa=p.virtualAccountNumber===binding.virtualAccountNumber
  const virtualAccountNumberIsNonempty=typeof p.virtualAccountNumber==='string'&&p.virtualAccountNumber!==''
  return Object.freeze({accountNumberMatchesPrimary,accountNumberMatchesApprovedVa,virtualAccountNumberMatchesApprovedVa,
    virtualAccountNumberIsMissing:p.virtualAccountNumber===undefined,virtualAccountNumberIsNull:p.virtualAccountNumber===null,
    virtualAccountNumberIsEmpty:p.virtualAccountNumber==='',virtualAccountNumberIsNonempty,
    rejectedPrimaryWithoutApprovedVa:accountNumberMatchesPrimary&&!virtualAccountNumberMatchesApprovedVa,
    rejectedApprovedVaWithConflictingVa:accountNumberMatchesApprovedVa&&virtualAccountNumberIsNonempty&&!virtualAccountNumberMatchesApprovedVa,
    rejectedUnrecognizedAccount:!accountNumberMatchesPrimary&&!accountNumberMatchesApprovedVa})
}

/** Internal classification only. Never retains raw input, SDK error, cause or signature. */
export class PilotWebhookRejection extends ApiError {
  readonly diagnostic:Readonly<{rejectionCode:RejectionCode;stage:RejectionStage;fields:readonly Field[];beneficiary?:BeneficiaryFlags}>
  constructor(rejectionCode:RejectionCode,stage:RejectionStage,invalidFields:readonly string[]=[],beneficiary?:BeneficiaryFlags){
    super(400,'INVALID_PROVIDER_PROOF','Payment proof could not be verified')
    const safe=beneficiary&&rejectionCode==='RECIPIENT_MISMATCH'&&stage==='recipient'&&beneficiaryFields.every(f=>typeof beneficiary[f]==='boolean')
      ?Object.freeze(Object.fromEntries(beneficiaryFields.map(f=>[f,beneficiary[f]]))) as BeneficiaryFlags:undefined
    this.diagnostic=Object.freeze({rejectionCode,stage,fields:Object.freeze(fields.filter(f=>invalidFields.includes(f))),...(safe?{beneficiary:safe}:{})})
  }
}

export function webhookSchemaRejection(error:ZodError,stage:'envelope'|'settlement_schema'){
  // Never emit arbitrary path segments, Zod messages, expected/received values or keys.
  const invalidFields=error.issues.flatMap(i=>i.path.filter((p):p is string=>typeof p==='string'))
  const signatureOnly=stage==='envelope'&&error.issues.every(i=>i.path.length===1&&i.path[0]==='signature')
  return new PilotWebhookRejection(signatureOnly?'SIGNATURE_INVALID':'SCHEMA_MISMATCH',stage,invalidFields)
}

export function webhookSdkRejection(error:unknown){
  // SDK 2.0.6 validates its input shape before it checks HMAC. Distinguish those
  // failures without forwarding messages that may contain provider-controlled keys.
  if(error instanceof WebhookError){
    if(error.message==='Data not integrity'||error.message==='Invalid signature')return new PilotWebhookRejection('SIGNATURE_INVALID','signature',['signature'])
    if(error.message==='Invalid webhook data'||error.message.startsWith('Invalid webhook data:')){
      const invalidFields=fields.filter(f=>error.message.startsWith('Invalid webhook data: '+f+' '))
      return new PilotWebhookRejection('SCHEMA_MISMATCH','sdk_shape',invalidFields)
    }
  }
  return new PilotWebhookRejection('VERIFICATION_ERROR','verification')
}
