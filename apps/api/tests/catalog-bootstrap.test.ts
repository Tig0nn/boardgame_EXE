import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,writeFile,cp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {assertBillingCatalog,canonical} from '../src/billing/migration-catalog.ts'
import {loadBillingMigration} from '../src/billing/migration-runner.ts'

const directory=new URL('../drizzle-proposals/pilot/',import.meta.url)
const expected=JSON.parse(await readFile(new URL('release-catalog.json',directory),'utf8'))
const bootstrap=(name:string,oid=10,superuser=true)=>({oid,rolname:name,rolsuper:superuser})
const cloud=()=>{const c=structuredClone(expected);for(const m of c.memberships)if(m.member==='postgres'&&m.grantor==='local_root')m.grantor='supabase_admin';return c}

test('local fixture and Supabase bootstrap identity map exactly four expected grantors without mutating either catalog',()=>{
  const before=canonical(expected),actual=cloud(),actualBefore=canonical(actual)
  assertBillingCatalog(expected,expected,bootstrap('local_root'),true)
  assertBillingCatalog(actual,expected,bootstrap('supabase_admin'))
  assert.equal(actual.memberships.filter((m:{grantor:string})=>m.grantor==='supabase_admin').length,4)
  assert.equal(canonical(expected),before);assert.equal(canonical(actual),actualBefore)
})

test('Cloud refuses local-only identity; arbitrary name, non-bootstrap OID and non-superuser fail closed',()=>{
  for(const b of [bootstrap('local_root'),bootstrap('postgres'),bootstrap('unapproved'),bootstrap('supabase_admin',16384),bootstrap('supabase_admin',10,false)])
    assert.throws(()=>assertBillingCatalog(cloud(),expected,b),/BOOTSTRAP_IDENTITY/)
})

test('wrong grantor or membership options remain real drift, including ordinary login membership',()=>{
  for(const patch of [{grantor:'postgres'},{grantor:'local_root'},{member:'other'},{admin_option:false},{inherit_option:true},{set_option:true}]){
    const c=cloud();Object.assign(c.memberships.find((m:{member:string})=>m.member==='postgres'),patch)
    assert.throws(()=>assertBillingCatalog(c,expected,bootstrap('supabase_admin')),/CATALOG_DRIFT/)
  }
  const c=cloud();c.memberships.find((m:{member:string})=>m.member==='exe_billing_api_login').grantor='supabase_admin'
  assert.throws(()=>assertBillingCatalog(c,expected,bootstrap('supabase_admin')),/CATALOG_DRIFT/)
})

test('missing/extra role or membership, owner, ACL, RLS and constraint drift are not normalized',()=>{
  const mutations=[
    (c:typeof expected)=>c.roles.pop(),
    (c:typeof expected)=>c.roles.push({...c.roles[0],rolname:'exe_billing_extra'}),
    (c:typeof expected)=>c.memberships.pop(),
    (c:typeof expected)=>c.memberships.push({...c.memberships[0],member:'unexpected'}),
    (c:typeof expected)=>{c.relations[0].owner='supabase_admin'},
    (c:typeof expected)=>{c.relations[0].relrowsecurity=false},
    (c:typeof expected)=>{c.tableAcl[0].is_grantable=!c.tableAcl[0].is_grantable},
    (c:typeof expected)=>{c.tableAcl[0].grantor='supabase_admin'},
    (c:typeof expected)=>c.constraints.pop(),
    (c:typeof expected)=>c.policies.pop(),
  ]
  for(const mutate of mutations){const c=cloud();mutate(c);assert.throws(()=>assertBillingCatalog(c,expected,bootstrap('supabase_admin')),/CATALOG_DRIFT/)}
})

test('mapping refuses a changed fixture tuple rather than laundering expected privileges',()=>{
  for(const patch of [{grantor:'postgres'},{role:'unreviewed'},{member:'other'},{admin_option:false},{inherit_option:true},{set_option:true}]){
    const changed=structuredClone(expected);Object.assign(changed.memberships.find((m:{member:string})=>m.member==='postgres'),patch)
    assert.throws(()=>assertBillingCatalog(cloud(),changed,bootstrap('supabase_admin')),/BOOTSTRAP_FIXTURE/)
  }
})

test('reviewed catalog hash and mapping manifest reject tampering before any database access',async()=>{
  const target=await mkdtemp(join(tmpdir(),'exe-catalog-hash-'));await cp(directory,target,{recursive:true})
  const artifact=await loadBillingMigration(target);assert.equal(artifact.sqlHash,'4887b16b97081ac98de99ebd4d9716f5fb9abd5b6a172a5235c7f14ad097ccb2')
  const file=join(target,'release-catalog.json'),original=await readFile(file,'utf8');await writeFile(file,original.replace('local_root','postgres'))
  await assert.rejects(()=>loadBillingMigration(target),/CATALOG_ARTIFACT/);await writeFile(file,original)
  const manifestFile=join(target,'release-manifest.json'),manifest=JSON.parse(await readFile(manifestFile,'utf8'))
  manifest.bootstrapMembershipMapping.targetGrantor='postgres';await writeFile(manifestFile,JSON.stringify(manifest))
  await assert.rejects(()=>loadBillingMigration(target),/CATALOG_MAPPING_MANIFEST/)
})
