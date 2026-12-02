import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

// Opt-in disposable database on an explicitly local QA cluster; never Cloud.
test('PostgreSQL: atomic settlement/rollback, concurrent replay, RLS and daily account/guest quota', {skip:!process.env.EXE_LOCAL_PSQL}, async()=>{
 const psql=process.env.EXE_LOCAL_PSQL!, db='exe_main_qa_'+randomUUID().replaceAll('-','')
 const base=['-X','-h','127.0.0.1','-p','55471','-U','local_root','-v','ON_ERROR_STOP=1','-At']
 const admin=(sql:string)=>execFileSync(psql,[...base,'-d','postgres'],{input:sql,encoding:'utf8'})
 const sql=(text:string)=>execFileSync(psql,[...base,'-d',db],{input:text,encoding:'utf8',stdio:['pipe','pipe','pipe']}).replaceAll('\r\n','\n').trim()
 const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
 admin(`create database ${db}`)
 try {
  sql(`create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   do $$begin if not exists(select from pg_roles where rolname='anon') then create role anon;end if;if not exists(select from pg_roles where rolname='authenticated') then create role authenticated;end if;if not exists(select from pg_roles where rolname='service_role') then create role service_role bypassrls;end if;end$$;
   insert into auth.users values('${a}'),('${b}');`)
  sql(readFileSync('supabase/migrations/20261202_playboard_auth_and_pro.sql','utf8'))
  sql(readFileSync('supabase/proposals/main_premium_atomic.PROPOSED.sql','utf8'))
  sql('grant usage on schema public to service_role,anon,authenticated; grant all on public.pro_orders,public.pro_processed_txs,public.pro_entitlements to service_role;')
  sql('grant usage on schema auth to authenticated;')
  sql(`insert into public.profiles(id) values('${a}'),('${b}');insert into public.user_progress(user_id,master_snapshot) values('${a}','{}'),('${b}','{}');`)
  assert.equal(sql(`set role authenticated;set request.jwt.claim.sub='${a}';select count(*) from public.user_progress;`),'SET\nSET\n1')
  assert.throws(()=>sql(`set role authenticated;set request.jwt.claim.sub='${a}';insert into public.user_progress(user_id,master_snapshot) values('${b}','{}') on conflict(user_id) do update set master_snapshot=excluded.master_snapshot;`))
  const now=Date.now(),expires=now+2592000000
  sql(`insert into public.pro_orders(order_code,user_id,amount_vnd,status,created_at,expires_at) values('PBPROAAAAAA','${a}',29000,'pending',${now},${now+86400000});`)
  const settle=(tx='sepay:42',owner=a,code='PBPROAAAAAA')=>`set role service_role;select public.pro_settle_sepay('${code}','${owner}','${tx}',29000,'synthetic.token',${now},${expires});`
  assert.equal(sql(settle('sepay:42',b)),'SET\nignored')
  // Force entitlement failure: no processed tx or paid order may leak out of a failed transaction.
  sql(`create function public.reject_fixture() returns trigger language plpgsql as $$begin raise exception 'SYNTHETIC_FAIL';end$$;create trigger fail_fixture before insert on public.pro_entitlements for each row execute function public.reject_fixture();`)
  assert.throws(()=>sql(settle()))
  assert.equal(sql("select status from public.pro_orders;select count(*) from public.pro_processed_txs;"),'pending\n0')
  sql('drop trigger fail_fixture on public.pro_entitlements;drop function public.reject_fixture();')
  const run=promisify(execFile)
  const results=await Promise.all(Array.from({length:6},()=>run(psql,[...base,'-d',db,'-c',settle()],{encoding:'utf8'})))
  assert.equal(results.filter(r=>r.stdout.replaceAll('\r\n','\n').trim()==='SET\npaid').length,1)
  assert.equal(sql('select count(*) from public.pro_processed_txs;select count(*) from public.pro_entitlements;'),'1\n1')
  assert.equal(sql(`select count(*) from public.pro_entitlements where user_id='${b}'`),'0')
  assert.throws(()=>sql(`set role authenticated; select public.pro_settle_sepay('PBPROAAAAAA','${a}','sepay:43',29000,'bad',${now},${expires})`))
  const quota=(subject:string,id:string|null=null,fingerprint='a'.repeat(64))=>JSON.parse(sql(`set role service_role;select public.pro_whatif_quota('${subject}',${id?`'${id}'`:'null'},${id?`'${fingerprint}'`:'null'});`).split('\n').at(-1)!)
  const guest='guest:'+randomUUID(),request=randomUUID()
  assert.equal(quota(guest,request).remaining,1)
  assert.equal(quota(guest,request).remaining,1)
  assert.throws(()=>quota(guest,request,'b'.repeat(64)))
  assert.equal(quota(guest,randomUUID()).remaining,0)
  assert.equal(quota(guest,randomUUID()).allowed,false)
  assert.equal(quota('guest:'+randomUUID()).remaining,2)
  assert.equal(quota('user:'+a).premium,true)
  assert.equal(quota('user:'+b).premium,false)
  sql(`update public.pro_entitlements set expires_at=0 where user_id='${a}'`)
  assert.equal(quota('user:'+a).premium,false)
  assert.equal(sql("select relrowsecurity from pg_class where oid='public.pro_whatif_usage'::regclass"),'t')
  assert.throws(()=>sql("set role anon;select * from public.pro_whatif_usage"))
 } finally {admin(`drop database ${db}`)}
})
