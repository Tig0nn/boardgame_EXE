import {readFile} from 'node:fs/promises'
import {z} from 'zod'
import {billingProject} from './pilot-config.ts'

/** Separate risk acceptance for an EMPTY, two-buyer pilot, never a V5 recovery attestation. */
export async function verifyIndependentPilotApproval(path:string,sourceCommit:string,localTest=false) {
  const a=z.object({format:z.literal('EXE_INDEPENDENT_INTERNAL_PILOT_APPROVAL_V1'),action:z.literal('apply-empty-independent-billing-pilot'),
    projectRef:z.literal(billingProject),sqlHash:z.literal('4887b16b97081ac98de99ebd4d9716f5fb9abd5b6a172a5235c7f14ad097ccb2'),
    sourceCommit:z.string().regex(/^[a-f0-9]{40}$/),issuedAt:z.iso.datetime(),expiresAt:z.iso.datetime(),synthetic:z.boolean(),
    preflightSha256:z.string().regex(/^[a-f0-9]{64}$/),maxBuyers:z.literal(2),maxCheckoutAttempts:z.literal(2),amountVnd:z.literal(29000),
    acceptNoVerifiedDisasterRecovery:z.literal(true),requireEmptyBillingRealm:z.literal(true),v5Status:z.literal('CHECKPOINT_BLOCKED')
  }).strict().parse(JSON.parse(await readFile(path,'utf8')))
  const now=Date.now(),issued=Date.parse(a.issuedAt),expires=Date.parse(a.expiresAt)
  if(a.sourceCommit!==sourceCommit||a.synthetic!==localTest||issued>now||expires<=now||expires-issued>7200000)throw Error('INDEPENDENT_APPROVAL_INVALID')
  return {preflightSha256:a.preflightSha256,independent:true as const}
}
