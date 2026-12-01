import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import type {ClientBase} from 'pg'
import {z} from 'zod'
import {billingCatalog,canonical,assertBillingCatalog,bootstrapMembershipMapping} from './migration-catalog.ts'
import {billingProject} from './pilot-config.ts'
import {verifyIndependentPilotApproval} from './independent-approval.ts'

export const baseMigrationHash='2d81e512619baf1588546f7c68f4df67c932f2d0160e6243ad1252d559f9cb4e'
export const outcomeMigrationHash='08524a5f425308928ee14b60db7c74a9093e20236fea3bfbdf92ce4f4fdaa2de'
// Approval/checkpoint binds the ordered release bundle; each historical SQL keeps its own journal hash.
export const migrationHash='4887b16b97081ac98de99ebd4d9716f5fb9abd5b6a172a5235c7f14ad097ccb2'
export const catalogHash='95af929ee4a41adbec9f638a9d0a23dfd150e902b4aac2b662786f13170ab68f'
const journal=[{id:'billing-pilot-0000',hash:baseMigrationHash},{id:'billing-pilot-0001',hash:outcomeMigrationHash}]
const sha=z.string().regex(/^[a-f0-9]{64}$/),digest=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
export async function loadBillingMigration(directory:string){
  const sql=(await readFile(resolve(directory,'0000_billing_pilot.PROPOSED.sql'),'utf8')).replaceAll('\r\n','\n')
  const manifest=JSON.parse(await readFile(resolve(directory,'manifest.json'),'utf8'))
  if(digest(sql)!==baseMigrationHash||manifest.sha256Utf8Lf!==baseMigrationHash||manifest.id!==journal[0].id||manifest.targetProject!==billingProject)throw Error('MIGRATION_ARTIFACT_MISMATCH')
  const outcomes=(await readFile(resolve(directory,'0001_order_outcomes.PROPOSED.sql'),'utf8')).replaceAll('\r\n','\n')
  const release=JSON.parse(await readFile(resolve(directory,'release-manifest.json'),'utf8'))
  if(digest(outcomes)!==outcomeMigrationHash||digest(JSON.stringify(journal))!==migrationHash||release.bundleSha256!==migrationHash||canonical(release.journal)!==canonical(journal)||release.targetProject!==billingProject)throw Error('MIGRATION_RELEASE_MISMATCH')
  if((sql.match(/^BEGIN;$/gm)??[]).length!==1||(sql.match(/^COMMIT;$/gm)??[]).length!==1)throw Error('MIGRATION_WRAPPER_MISMATCH')
  if((outcomes.match(/^BEGIN;$/gm)??[]).length!==1||(outcomes.match(/^COMMIT;$/gm)??[]).length!==1)throw Error('MIGRATION_WRAPPER_MISMATCH')
  const catalogText=(await readFile(resolve(directory,'release-catalog.json'),'utf8')).replaceAll('\r\n','\n')
  if(digest(catalogText)!==catalogHash||release.catalogSha256Utf8Lf!==catalogHash)throw Error('CATALOG_ARTIFACT_MISMATCH')
  if(canonical(release.bootstrapMembershipMapping)!==canonical(bootstrapMembershipMapping))throw Error('CATALOG_MAPPING_MANIFEST_MISMATCH')
  const catalog=JSON.parse(catalogText) as Awaited<ReturnType<typeof billingCatalog>>
  if(catalog.relations.length!==7||catalog.constraints.length!==44||catalog.policies.length!==10)throw Error('CATALOG_ARTIFACT_MISMATCH')
  const unwrap=(text:string)=>text.replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'')
  return{sqlHash:migrationHash,body:unwrap(sql)+'\n'+unwrap(outcomes),catalog,journal}
}
export function migrationTarget(project:string,url:string,localTest=false){
  if(project!==billingProject)throw Error('MIGRATION_PROJECT_MISMATCH')
  const u=new URL(url)
  if(!['postgres:','postgresql:'].includes(u.protocol)||u.search||u.hash)throw Error('INVALID_MIGRATION_TARGET')
  if(localTest){
    if(process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test'||u.hostname!=='127.0.0.1'||!/^\/exe_pilot_[a-z0-9_]+$/.test(u.pathname)||u.username!=='postgres'||u.password)throw Error('LOCAL_TEST_TARGET_REFUSED')
  }else{
    const direct=u.hostname===`db.${billingProject}.supabase.co`,pooler=/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname)
    if((!direct&&!pooler)||u.pathname!=='/postgres'||(u.port&&u.port!=='5432')||!u.password||decodeURIComponent(u.username)!==(direct?'postgres':'postgres.'+billingProject))throw Error('INVALID_MIGRATION_TARGET')
  }
  return u
}
const approvalShape=z.object({action:z.literal('apply-billing-pilot-release-0000-0001'),projectRef:z.literal(billingProject),sqlHash:z.literal(migrationHash),sourceCommit:z.string().regex(/^[a-f0-9]{40}$/),expiresAt:z.iso.datetime(),backupManifestSha256:sha}).strict()
const checkpointShape=z.object({format:z.literal('EXE_BILLING_CHECKPOINT_V1'),projectRef:z.literal(billingProject),sqlHash:z.literal(migrationHash),stage:z.literal('pre-migration'),createdAt:z.iso.datetime(),synthetic:z.boolean(),preflightSha256:sha,
  archive:z.object({file:z.string().min(1),sha256:sha}).strict(),independentCopy:z.object({file:z.string().min(1),sha256:sha,ownerAttestedIndependent:z.literal(true)}).strict(),restore:z.object({status:z.literal('PASS'),ledgerParity:z.literal(true),aclParity:z.literal(true),authBoundaryAcknowledged:z.literal(true)}).strict()}).strict()
export async function verifyApplyGate(approvalPath:string|undefined,checkpointPath:string|undefined,sourceCommit:string,localTest=false){
  if(!approvalPath||!checkpointPath)throw Error('APPROVAL_AND_BACKUP_REQUIRED')
  const approval=approvalShape.parse(JSON.parse(await readFile(approvalPath,'utf8'))),raw=await readFile(checkpointPath)
  const b=checkpointShape.parse(JSON.parse(raw.toString('utf8'))),now=Date.now()
  if(approval.sourceCommit!==sourceCommit||Date.parse(approval.expiresAt)<=now||Date.parse(approval.expiresAt)>now+86400000||digest(raw)!==approval.backupManifestSha256
    ||Date.parse(b.createdAt)>now||now-Date.parse(b.createdAt)>86400000||b.synthetic!==localTest)throw Error('APPROVAL_OR_BACKUP_STALE')
  const base=dirname(resolve(checkpointPath)),first=resolve(base,b.archive.file),second=resolve(base,b.independentCopy.file)
  if(first===second||b.archive.sha256!==b.independentCopy.sha256||digest(await readFile(first))!==b.archive.sha256||digest(await readFile(second))!==b.independentCopy.sha256)throw Error('BACKUP_CHECKSUM_MISMATCH')
  // Distinct files/hashes are verified; physical independence and restore attestations are Owner assertions.
  return{preflightSha256:b.preflightSha256}
}
async function compatibility(c:ClientBase){
  const r=(await c.query("SELECT current_user,pg_get_userbyid(d.datdba) owner,r.rolsuper,r.rolcreaterole,has_database_privilege(current_user,current_database(),'CREATE') can_create,has_schema_privilege(current_user,'auth','USAGE') auth_usage,has_column_privilege(current_user,'auth.users','id','REFERENCES') auth_ref FROM pg_roles r CROSS JOIN pg_database d WHERE r.rolname=current_user AND d.datname=current_database()")).rows[0]
  if(!r||r.current_user!=='postgres'||r.owner!=='postgres'||r.rolsuper||!r.rolcreaterole||!r.can_create||!r.auth_usage||!r.auth_ref)throw Error('MIGRATION_ROLE_INCOMPATIBLE')
  if((await c.query("SELECT to_regnamespace('drizzle') n")).rows[0].n)throw Error('GAMEPLAY_DATABASE_REFUSED')
}
export async function migrationPreflight(c:ClientBase){
  await compatibility(c)
  const schema=(await c.query("SELECT to_regnamespace('billing_pilot') n")).rows[0].n
  if(schema){if(!(await c.query("SELECT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='billing_pilot' AND c.relname='migration_journal' AND c.relkind='r') ok")).rows[0].ok)throw Error('PARTIAL_BILLING_SCHEMA');return{state:'applied' as const}}
  if((await c.query("SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'exe_billing_%'")).rows[0].n!==0)throw Error('BILLING_ROLE_COLLISION')
  const users=(await c.query('SELECT id::text FROM auth.users ORDER BY id')).rows
  return{state:'pending' as const,preflightSha256:digest(canonical({project:billingProject,sqlHash:migrationHash,users,rolesAbsent:true,schemaAbsent:true}))}
}
async function verifyCatalog(c:ClientBase,a:Awaited<ReturnType<typeof loadBillingMigration>>,localTest=false){
  const rows=(await c.query('SELECT id,source_sha256 FROM billing_pilot.migration_journal ORDER BY id')).rows
  if(rows.length!==a.journal.length||rows.some((r,i)=>r.id!==a.journal[i].id||r.source_sha256!==a.journal[i].hash))throw Error('BILLING_JOURNAL_DRIFT')
  const bootstrap=(await c.query('SELECT oid::int AS oid,rolname,rolsuper FROM pg_catalog.pg_roles WHERE oid=10')).rows[0]
  assertBillingCatalog(await billingCatalog(c),a.catalog,bootstrap,localTest)
  const s=(await c.query('SELECT project_ref,issuer FROM billing_pilot.settings WHERE id=true')).rows[0]
  if(s?.project_ref!==billingProject||s.issuer!==`https://${billingProject}.supabase.co/auth/v1`)throw Error('BILLING_SETTINGS_DRIFT')
}
export async function runBillingMigration(c:ClientBase,a:Awaited<ReturnType<typeof loadBillingMigration>>,options:{projectRef:string;connectionUrl:string;localTest?:boolean;action?:'check'|'apply';approvalPath?:string;checkpointPath?:string;independentApprovalPath?:string;sourceCommit:string}){
  migrationTarget(options.projectRef,options.connectionUrl,options.localTest)
  if(options.independentApprovalPath&&(options.approvalPath||options.checkpointPath))throw Error('MIXED_MIGRATION_APPROVALS_REFUSED')
  const apply=options.action==='apply',gate=apply?options.independentApprovalPath
    ?await verifyIndependentPilotApproval(options.independentApprovalPath,options.sourceCommit,options.localTest)
    :await verifyApplyGate(options.approvalPath,options.checkpointPath,options.sourceCommit,options.localTest):null
  await c.query(apply?'BEGIN':'BEGIN READ ONLY')
  let commitAttempted=false
  try{
    // Never accept an empty Auth baseline merely because RLS hid its rows.
    // row_security=off refuses such reads; it does not bypass RLS or grant privileges.
    await c.query("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='60s'; SET LOCAL row_security=off")
    if(apply&&!(await c.query("SELECT pg_try_advisory_xact_lock(hashtextextended('exe-billing-pilot-bootstrap',0)) ok")).rows[0].ok)throw Error('BILLING_MIGRATION_BUSY')
    const before=await migrationPreflight(c)
    if(before.state==='applied'){await verifyCatalog(c,a,options.localTest);await c.query('COMMIT');return{status:apply?'NOOP':'VERIFIED',runtimeOwnerProbe:'REQUIRES_RESTRICTED_LOGIN_STAGE'}}
    if(!apply){await c.query('COMMIT');return{status:'PENDING',preflightSha256:before.preflightSha256}}
    if(gate?.preflightSha256!==before.preflightSha256)throw Error('BACKUP_BASELINE_CHANGED')
    if(options.independentApprovalPath){
      // This exception can bootstrap only a genuinely empty dedicated realm.
      if((await c.query('SELECT count(*)::int n FROM auth.users')).rows[0].n!==0
        ||(await c.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n!==0)throw Error('EMPTY_INDEPENDENT_REALM_REQUIRED')
    }
    await c.query(a.body)
    for(const item of a.journal)await c.query('INSERT INTO billing_pilot.migration_journal(id,source_sha256) VALUES($1,$2)',[item.id,item.hash])
    await verifyCatalog(c,a,options.localTest)
    const s=(await c.query('SELECT purchases_enabled,attempts_used,channel,epoch FROM billing_pilot.settings')).rows[0]
    if(s.purchases_enabled||s.attempts_used!==0||s.channel!=='UNCONFIGURED'||Number(s.epoch)!==0)throw Error('UNSAFE_INITIAL_SETTINGS')
    for(const table of ['buyers','orders','inbox','receipts','entitlements'])if((await c.query('SELECT count(*)::int n FROM billing_pilot.'+table)).rows[0].n!==0)throw Error('UNEXPECTED_SEEDED_DATA')
    commitAttempted=true;await c.query('COMMIT')
  }catch(e){try{await c.query('ROLLBACK')}catch{/* a lost connection cannot prove rollback */}if(apply&&commitAttempted)throw Error('MIGRATION_COMMIT_OUTCOME_UNKNOWN_RUN_READONLY_CHECK',{cause:e});throw e}
  // Independent transaction after COMMIT. Failure means preserve committed DDL and stop, never undo/retry.
  await c.query('BEGIN READ ONLY')
  try{await verifyCatalog(c,a,options.localTest);await c.query('COMMIT')}catch{await c.query('ROLLBACK');throw Error('POST_COMMIT_VERIFICATION_FAILED_NO_AUTO_RESTORE')}
  return{status:'APPLIED',runtimeOwnerProbe:'REQUIRES_RESTRICTED_LOGIN_STAGE'}
}
export async function probeBillingOwnerIsolation(c:ClientBase,a:{owner:string;order:string},b:{owner:string;order:string}){
  if((await c.query('SELECT current_user')).rows[0].current_user!=='exe_billing_api'||a.owner===b.owner||a.order===b.order)throw Error('RESTRICTED_OWNER_PROBE_REQUIRED')
  for(const own of [a,b]){
    await c.query('BEGIN READ ONLY')
    try{await c.query("SELECT set_config('exe.billing_owner',$1,true)",[own.owner]);const r=(await c.query('SELECT id FROM billing_pilot.orders ORDER BY id')).rows
      if(r.length!==1||r[0].id!==own.order)throw Error('OWNER_ISOLATION_FAILED');await c.query('COMMIT')
    }catch(e){await c.query('ROLLBACK');throw e}
  }
  if((await c.query('SELECT id FROM billing_pilot.orders')).rowCount!==0)throw Error('OWNER_CONTEXT_LEAK')
  return'PASS'
}
