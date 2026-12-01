import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readPilotConfig} from '../src/billing/pilot-config.ts'
import {verifyIndependentPilotApproval} from '../src/billing/independent-approval.ts'
import {migrationHash} from '../src/billing/migration-runner.ts'

const base={NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PILOT_MODE:'mock',EXE_PILOT_PROJECT_REF:'whafkpoyjevhicmsfwtr',EXE_PILOT_CHANNEL:'internal-fixture',EXE_PILOT_EPOCH:'202612010001',EXE_PILOT_RETURN_ORIGIN:'https://billing.example.test'}
test('independent checkout requires explicit server-side approval; default legacy backup gate remains',()=>{
  assert.equal(readPilotConfig(base)?.checkoutPolicy,'backup_checkpoint')
  assert.throws(()=>readPilotConfig({...base,EXE_PILOT_CHECKOUT_POLICY:'independent_internal'}))
  const cfg=readPilotConfig({...base,EXE_PILOT_CHECKOUT_POLICY:'independent_internal',EXE_PILOT_INDEPENDENT_APPROVAL:'owner-approved-two-buyer-independent-pilot'})!
  assert.equal(cfg.checkoutPolicy,'independent_internal');assert.equal(cfg.allowPurchases,false)
})

test('independent migration approval is distinct, exact, short-lived, synthetic-safe and never fabricates V5 PASS',async()=>{
  await assert.rejects(()=>verifyIndependentPilotApproval(fileURLToPath(new URL('../templates/billing-independent-approval.json.template',import.meta.url)),'a'.repeat(40),false))
  const dir=await mkdtemp(join(tmpdir(),'exe-independent-')),file=join(dir,'approval.json'),source='a'.repeat(40)
  const approval={format:'EXE_INDEPENDENT_INTERNAL_PILOT_APPROVAL_V1',action:'apply-empty-independent-billing-pilot',projectRef:'whafkpoyjevhicmsfwtr',sqlHash:migrationHash,sourceCommit:source,
    issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),synthetic:true,preflightSha256:'b'.repeat(64),maxBuyers:2,maxCheckoutAttempts:2,amountVnd:29000,
    acceptNoVerifiedDisasterRecovery:true,requireEmptyBillingRealm:true,v5Status:'CHECKPOINT_BLOCKED'}
  await writeFile(file,JSON.stringify(approval));assert.equal((await verifyIndependentPilotApproval(file,source,true)).preflightSha256,approval.preflightSha256)
  for(const patch of [{projectRef:'wrong'},{sourceCommit:'c'.repeat(40)},{maxBuyers:3},{amountVnd:1},{v5Status:'PASS'},{acceptNoVerifiedDisasterRecovery:false},{requireEmptyBillingRealm:false},{issuedAt:new Date(Date.now()+100000).toISOString()},{expiresAt:new Date(Date.now()-100000).toISOString()},{expiresAt:new Date(Date.now()+86400000).toISOString()}]){
    await writeFile(file,JSON.stringify({...approval,...patch}));await assert.rejects(()=>verifyIndependentPilotApproval(file,source,true))
  }
  await writeFile(file,JSON.stringify(approval));await assert.rejects(()=>verifyIndependentPilotApproval(file,source,false))
})
