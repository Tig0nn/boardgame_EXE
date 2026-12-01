import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {Pool} from 'pg'
import {loadBillingMigration,migrationTarget,runBillingMigration,verifyApplyGate} from '../src/billing/migration-runner.ts'
import {verifyIndependentPilotApproval} from '../src/billing/independent-approval.ts'

// No dotenv, startup hook or default apply. Never print a connection string/upstream exception.
async function main(){
  const args=process.argv.slice(2),action=args[0]??'check'
  if((action!=='check'&&action!=='apply')||args.slice(1).some(x=>!['--local-test'].includes(x)))throw Error('Use check|apply [--local-test]; paths/config are supplied through approved environment')
  const artifact=await loadBillingMigration(resolve('drizzle-proposals/pilot'))
  const raw=process.env.EXE_BILLING_MIGRATION_DATABASE_URL
  if(!raw){if(action==='apply')throw Error('Database configuration required');console.log(JSON.stringify({status:'ARTIFACT_ONLY',sqlHash:artifact.sqlHash,databaseVerified:false,applied:false}));return}
  const project=process.env.EXE_BILLING_MIGRATION_PROJECT_REF??'',local=args.includes('--local-test')
  migrationTarget(project,raw,local)
  const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  const approvalPath=process.env.EXE_BILLING_MIGRATION_APPROVAL_FILE,checkpointPath=process.env.EXE_BILLING_MIGRATION_CHECKPOINT_FILE
  const independentApprovalPath=process.env.EXE_BILLING_INDEPENDENT_APPROVAL_FILE
  if(independentApprovalPath&&(approvalPath||checkpointPath))throw Error('Mixed approvals refused')
  if(action==='apply'){
    if(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Apply requires clean committed source')
    if(independentApprovalPath)await verifyIndependentPilotApproval(independentApprovalPath,sourceCommit,local)
    else await verifyApplyGate(approvalPath,checkpointPath,sourceCommit,local)
  }
  const pool=new Pool({connectionString:raw,max:1,connectionTimeoutMillis:5000,...(!local?{ssl:{ca:await readFile(process.env.EXE_BILLING_MIGRATION_CA_FILE??'','utf8'),rejectUnauthorized:true}}:{})})
  const c=await pool.connect()
  try{console.log(JSON.stringify(await runBillingMigration(c,artifact,{projectRef:project,connectionUrl:raw,action,localTest:local,approvalPath,checkpointPath,independentApprovalPath,sourceCommit})))}finally{c.release();await pool.end()}
}
void main().catch(()=>{console.error('BILLING_MIGRATION_REFUSED: inspect approved target, artifact, role, approval and backup gates. No automatic retry.');process.exitCode=1})
