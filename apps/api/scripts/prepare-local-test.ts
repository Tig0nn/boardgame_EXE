import {Pool} from 'pg'

// Synthetic CI fixture only. Never accepts a Supabase host or DB password.
if(process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test')throw Error('SYNTHETIC_TEST_ONLY')
const url=new URL(process.env.EXE_PILOT_TEST_DATABASE_URL??'')
if(url.hostname!=='127.0.0.1'||url.pathname!=='/postgres'||url.username!=='local_root'||url.password||url.search)throw Error('SYNTHETIC_TARGET_REQUIRED')
const db=new Pool({connectionString:url.href})
try{
  const exists=(await db.query("SELECT count(*)::int n FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','supabase_admin','supabase_auth_admin') OR rolname LIKE 'exe_billing_%'")).rows[0].n
  if(exists!==0)throw Error('FRESH_SYNTHETIC_CLUSTER_REQUIRED')
  await db.query('BEGIN')
  await db.query('CREATE ROLE postgres LOGIN CREATEROLE CREATEDB NOINHERIT BYPASSRLS;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE supabase_admin;CREATE ROLE supabase_auth_admin;GRANT supabase_admin,supabase_auth_admin TO postgres WITH ADMIN OPTION')
  await db.query('COMMIT');console.log('SYNTHETIC_BILLING_FIXTURE_READY')
}finally{await db.end()}
