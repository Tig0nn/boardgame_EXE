import type { ClientBase } from 'pg'

/** Stable names/ACL tuples, not OIDs; NULL table ACL means owner defaults, not no access. */
export async function billingCatalog(c:ClientBase){
  return {
    columns:(await c.query("SELECT c.relname,t.attname,format_type(t.atttypid,t.atttypmod) type,t.attnotnull,t.attidentity,t.attgenerated,pg_get_expr(d.adbin,d.adrelid) default_expr FROM pg_attribute t JOIN pg_class c ON c.oid=t.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=t.attrelid AND d.adnum=t.attnum WHERE n.nspname='billing_pilot' AND t.attnum>0 AND NOT t.attisdropped ORDER BY c.relname,t.attnum")).rows,
    extraRelations:(await c.query("SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='billing_pilot' AND c.relkind NOT IN ('r','i') ORDER BY c.relname")).rows,
    functions:(await c.query("SELECT p.proname,pg_get_function_identity_arguments(p.oid) arguments,p.prosecdef FROM pg_proc p WHERE p.pronamespace='billing_pilot'::regnamespace ORDER BY p.proname,p.oid")).rows,
    triggers:(await c.query("SELECT c.relname,t.tgname,pg_get_triggerdef(t.oid) definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='billing_pilot'::regnamespace AND NOT t.tgisinternal ORDER BY c.relname,t.tgname")).rows,
    relations:(await c.query("SELECT n.nspname,c.relname,pg_get_userbyid(c.relowner) owner,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='billing_pilot' AND c.relkind='r' ORDER BY n.nspname,c.relname")).rows,
    constraints:(await c.query("SELECT n.nspname,c.relname,p.conname,p.contype,p.convalidated,pg_get_constraintdef(p.oid) definition FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='billing_pilot' ORDER BY n.nspname,c.relname,p.conname")).rows,
    policies:(await c.query("SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='billing_pilot' ORDER BY schemaname,tablename,policyname")).rows,
    tableAcl:(await c.query("SELECT n.nspname,c.relname,pg_get_userbyid(a.grantor) grantor,CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END grantee,a.privilege_type,a.is_grantable FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE n.nspname='billing_pilot' AND c.relkind='r' ORDER BY 1,2,3,4,5,6")).rows,
    columnAcl:(await c.query("SELECT n.nspname,c.relname,t.attname,pg_get_userbyid(a.grantor) grantor,CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END grantee,a.privilege_type,a.is_grantable FROM pg_attribute t JOIN pg_class c ON c.oid=t.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(t.attacl) a WHERE n.nspname='billing_pilot' ORDER BY 1,2,3,4,5,6,7")).rows,
    schemaAcl:(await c.query("SELECT n.nspname,pg_get_userbyid(n.nspowner) owner,pg_get_userbyid(a.grantor) grantor,CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END grantee,a.privilege_type,a.is_grantable FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a WHERE n.nspname='billing_pilot' ORDER BY 1,2,3,4,5,6")).rows,
    roles:(await c.query("SELECT rolname,rolsuper,rolcreaterole,rolcreatedb,rolbypassrls,rolinherit,rolcanlogin FROM pg_roles WHERE rolname LIKE 'exe_billing_%' ORDER BY rolname")).rows,
    memberships:(await c.query("SELECT r.rolname role,m.rolname member,g.rolname grantor,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname LIKE 'exe_billing_%' ORDER BY 1,2,3")).rows,
  }
}
export function canonical(value:unknown):string{
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
  if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}'
  return JSON.stringify(value)
}

// PostgreSQL 17 grants a non-superuser creator ADMIN=true/INHERIT=false/SET=false
// through the bootstrap superuser (OID 10). Only these four reviewed rows vary
// by cluster bootstrap name. Actual catalog tuples are never rewritten.
export const bootstrapMembershipMapping=Object.freeze({
  version:1,bootstrapOid:10,fixtureGrantor:'local_root',targetGrantor:'supabase_admin',
  member:'postgres',roles:Object.freeze(['exe_billing_api','exe_billing_api_login','exe_billing_fulfillment','exe_billing_fulfillment_login']),
  admin_option:true,inherit_option:false,set_option:false,
})
type Catalog=Awaited<ReturnType<typeof billingCatalog>>
type BootstrapIdentity={oid:number;rolname:string;rolsuper:boolean}
export function assertBillingCatalog(actual:Catalog,reviewed:Catalog,bootstrap:BootstrapIdentity|undefined,localTest=false){
  const p=bootstrapMembershipMapping
  if(!bootstrap||bootstrap.oid!==p.bootstrapOid||bootstrap.rolsuper!==true
    ||!(bootstrap.rolname===p.targetGrantor||localTest&&bootstrap.rolname===p.fixtureGrantor))throw Error('BILLING_BOOTSTRAP_IDENTITY_REFUSED')
  const isCreator=(m:Catalog['memberships'][number])=>p.roles.includes(m.role)&&m.member===p.member
  const creatorRows=reviewed.memberships.filter(isCreator)
  const exactRows=p.roles.map(role=>({role,member:p.member,grantor:p.fixtureGrantor,admin_option:p.admin_option,inherit_option:p.inherit_option,set_option:p.set_option}))
  if(canonical(creatorRows)!==canonical(exactRows))throw Error('BILLING_BOOTSTRAP_FIXTURE_MISMATCH')
  const expected={...reviewed,memberships:reviewed.memberships.map(m=>isCreator(m)?{...m,grantor:bootstrap.rolname}:m)}
  if(canonical(actual)!==canonical(expected))throw Error('BILLING_CATALOG_DRIFT')
}
