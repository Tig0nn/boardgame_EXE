import {Pool} from 'pg'
const url=new URL(process.env.EXE_PILOT_TEST_DATABASE_URL??'')
if(process.env.NODE_ENV!=='test'||process.env.EXE_ENV!=='local-billing-test'||url.hostname!=='127.0.0.1'||url.pathname!=='/postgres')throw Error('LOCAL_DISPOSABLE_ONLY')
const db=new Pool({connectionString:url.href})
try{
 for(const role of ['anon','authenticated'])if(!(await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)await db.query('CREATE ROLE '+role+' NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS')
}finally{await db.end()}
