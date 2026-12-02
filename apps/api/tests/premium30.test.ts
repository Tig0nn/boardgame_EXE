import test from 'node:test'
import assert from 'node:assert/strict'
import {premium30Product, accessAt, vietnamDay, readPremium30StagingConfig} from '../src/premium30/policy.ts'

test('one price, 30 days, one explicit purchase and no subscription',()=>{
 assert.equal(premium30Product.amountVnd,29000);assert.equal(premium30Product.durationDays,30)
 assert.equal(premium30Product.autoRenew,false)
 assert.deepEqual(premium30Product.features,['what_if_unlimited','chapter_4','chapter_5'])
})
test('access uses server instant and expires at the exact 720-hour boundary without a worker',()=>{
 const start=new Date('2026-12-02T06:00:00Z'),end=new Date(+start+720*3600000)
 const grant={startsAt:start,expiresAt:end,revoked:false}
 assert.equal(accessAt([grant],start).premium,true)
 assert.equal(accessAt([grant],new Date(+end-1)).premium,true)
 assert.equal(accessAt([grant],end).premium,false)
 assert.equal(accessAt([{...grant,revoked:true}],start).premium,false)
 assert.equal(accessAt([grant],new Date(+start-1)).premium,false)
 assert.equal(accessAt([],start).freeWhatIfPerDay,2)
})
test('daily reset is midnight Asia/Ho_Chi_Minh, independent of client timezone',()=>{
 assert.equal(vietnamDay(new Date('2026-12-02T16:59:59Z')),'2026-12-02')
 assert.equal(vietnamDay(new Date('2026-12-02T17:00:00Z')),'2026-12-03')
})
test('staging cannot silently become live or load a cloud DB; purchases default OFF',()=>{
 const env={NODE_ENV:'test',EXE_ENV:'local-billing-test',EXE_PREMIUM30_MODE:'mock',EXE_PREMIUM30_DATABASE_URL:'postgresql://local_root@127.0.0.1:55471/exe_p30_synthetic'}
 assert.equal(readPremium30StagingConfig(env)?.allowPurchases,false)
 assert.equal(readPremium30StagingConfig({}),null)
 for(const patch of [{EXE_PREMIUM30_MODE:'live'},{NODE_ENV:'production'},{EXE_PREMIUM30_DATABASE_URL:'postgresql://postgres@cloud.example/postgres'}])assert.throws(()=>readPremium30StagingConfig({...env,...patch}))
})
