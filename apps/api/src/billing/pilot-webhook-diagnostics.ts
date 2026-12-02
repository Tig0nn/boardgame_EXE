import {WebhookError} from '@payos/node'
import type {ZodError} from 'zod'
import {ApiError} from '../errors.ts'

type RejectionCode='SIGNATURE_INVALID'|'SCHEMA_MISMATCH'|'RECIPIENT_MISMATCH'|'BINDING_MISMATCH'|'BIN_MISMATCH'|'VERIFICATION_UNAVAILABLE'|'VERIFICATION_ERROR'
type RejectionStage='envelope'|'sdk_shape'|'signature'|'settlement_schema'|'binding'|'recipient'|'bin'|'verification'
const fields=['data','signature','code','desc','success','orderCode','amount','description','accountNumber','reference','transactionDateTime','currency','paymentLinkId','virtualAccountNumber','virtualAccountName','bin','counterAccountBankId','counterAccountBankName','counterAccountName','counterAccountNumber'] as const
type Field=typeof fields[number]

/** Internal classification only. Never retains raw input, SDK error, cause or signature. */
export class PilotWebhookRejection extends ApiError {
  readonly diagnostic:Readonly<{rejectionCode:RejectionCode;stage:RejectionStage;fields:readonly Field[]}>
  constructor(rejectionCode:RejectionCode,stage:RejectionStage,invalidFields:readonly string[]=[]){
    super(400,'INVALID_PROVIDER_PROOF','Payment proof could not be verified')
    this.diagnostic=Object.freeze({rejectionCode,stage,fields:Object.freeze(fields.filter(f=>invalidFields.includes(f)))})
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
