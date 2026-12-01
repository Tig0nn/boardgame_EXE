import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import {mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {randomBytes,createHash} from 'node:crypto'
import { loadBillingMigration, migrationTarget, verifyApplyGate,baseMigrationHash,migrationHash } from '../src/billing/migration-runner.ts'

test('exact approved SQL is immutable; default CLI path does no DDL',async()=>{
  const a=await loadBillingMigration(resolve(import.meta.dirname,'../drizzle-proposals/pilot'))
  assert.equal(baseMigrationHash,'2d81e512619baf1588546f7c68f4df67c932f2d0160e6243ad1252d559f9cb4e')
  assert.equal(a.sqlHash,migrationHash);assert.equal(a.journal.length,2)
  assert.equal(a.catalog.relations.length,7)
})
test('wrong project/host/username/TLS option fails before connecting',()=>{
  for(const url of ['postgresql://postgres:public-fixture@db.yqikecqeijeaygmmjdyg.supabase.co/postgres',
    'postgresql://postgres:public-fixture@db.whafkpoyjevhicmsfwtr.supabase.co/postgres?sslmode=disable',
    'postgresql://exe_billing_api_login:public-fixture@db.whafkpoyjevhicmsfwtr.supabase.co/postgres'])assert.throws(()=>migrationTarget('whafkpoyjevhicmsfwtr',url,false))
  assert.throws(()=>migrationTarget('wrong','postgresql://postgres@127.0.0.1/exe_pilot_test',true))
})

test('operator templates are valid JSON but cannot authorize any apply',async()=>{
  const directory=resolve(import.meta.dirname,'../templates')
  for(const file of ['billing-approval.json.template','billing-checkpoint.json.template'])JSON.parse(await readFile(resolve(directory,file),'utf8'))
  await assert.rejects(()=>verifyApplyGate(resolve(directory,'billing-approval.json.template'),resolve(directory,'billing-checkpoint.json.template'),'a'.repeat(40),false))
})
test('apply refuses absent/expired approval and missing verified backup',async()=>{
  await assert.rejects(()=>verifyApplyGate(undefined,undefined,'a'.repeat(40)))
  const dir=await mkdtemp(resolve(tmpdir(),'exe-pilot-approval-')),approval=resolve(dir,'approval.json'),backup=resolve(dir,'backup.json'),bytes=randomBytes(64),hash=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex'),source='a'.repeat(40)
  await writeFile(resolve(dir,'one.enc'),bytes);await writeFile(resolve(dir,'two.enc'),bytes)
  const manifest={format:'EXE_BILLING_CHECKPOINT_V1',projectRef:'whafkpoyjevhicmsfwtr',sqlHash:migrationHash,stage:'pre-migration',createdAt:new Date().toISOString(),synthetic:true,preflightSha256:'b'.repeat(64),archive:{file:'one.enc',sha256:hash(bytes)},independentCopy:{file:'two.enc',sha256:hash(bytes),ownerAttestedIndependent:true},restore:{status:'PASS',ledgerParity:true,aclParity:true,authBoundaryAcknowledged:true}}
  await writeFile(backup,JSON.stringify(manifest))
  const gate={action:'apply-billing-pilot-release-0000-0001',projectRef:manifest.projectRef,sqlHash:manifest.sqlHash,sourceCommit:source,expiresAt:new Date(Date.now()+3600000).toISOString(),backupManifestSha256:hash(await readFile(backup))}
  await writeFile(approval,JSON.stringify(gate));assert.equal((await verifyApplyGate(approval,backup,source,true)).preflightSha256,manifest.preflightSha256)
  await assert.rejects(()=>verifyApplyGate(approval,backup,'c'.repeat(40),true))
  await assert.rejects(()=>verifyApplyGate(approval,backup,source,false)) // synthetic checkpoint cannot authorize Cloud.
  await writeFile(approval,JSON.stringify({...gate,expiresAt:new Date(Date.now()-1000).toISOString()}));await assert.rejects(()=>verifyApplyGate(approval,backup,source,true))
  await writeFile(approval,JSON.stringify({...gate,projectRef:'wrong'}));await assert.rejects(()=>verifyApplyGate(approval,backup,source,true))
  await writeFile(approval,JSON.stringify(gate));await writeFile(resolve(dir,'two.enc'),randomBytes(64));await assert.rejects(()=>verifyApplyGate(approval,backup,source,true),/BACKUP_CHECKSUM/)
})
