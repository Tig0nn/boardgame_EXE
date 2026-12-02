# Billing bootstrap catalog compatibility fix

Baseline: `5449d70057274ce1137bfc5d62ee938c774bc305`, Draft PR #23.
Scope: checker/manifest + local tests/CI only; no Cloud apply or new execution.

## Root cause and constrained fix

PostgreSQL 17 automatically gives a non-superuser CREATEROLE actor ADMIN=true,
INHERIT=false, SET=false on each created role, with the **bootstrap superuser**
as grantor. The fixture's bootstrap is `local_root`; the billing Cloud project's
OID 10 is `supabase_admin`. `postgres` creates four roles, hence four affected
membership tuples. Ordinary grants from `postgres` are a different scope.

Primary references:
- https://www.postgresql.org/docs/17/role-attributes.html
- https://raw.githubusercontent.com/postgres/postgres/REL_17_12/src/backend/commands/user.c
  (implicit grant sets all three options explicitly and uses BOOTSTRAP_SUPERUSERID).

`migration-catalog.ts` builds a new expected catalog only after validating:

1. `pg_catalog.pg_roles` reports OID 10, SUPERUSER=true, name `supabase_admin`.
   `local_root` is additionally accepted only when the guarded local-test target
   mode is explicitly enabled. Arbitrary names/OIDs/non-superusers are rejected.
2. The pinned fixture contains exactly four original creator tuples: roles
   `exe_billing_api`, `exe_billing_api_login`, `exe_billing_fulfillment`,
   `exe_billing_fulfillment_login`; member `postgres`; fixture grantor
   `local_root`; ADMIN=true, INHERIT=false, SET=false.
3. Only those four **expected** grantor names map to the verified bootstrap name.
   Actual catalog rows are not rewritten. All role/member/option fields, ordinary
   membership grantors, owner, ACL, RLS, constraints and other fields still undergo
   full canonical equality. Nothing is mapped to `postgres`.

`migration-runner.ts` now also pins the complete original expected-catalog hash
and exact mapping policy in the release manifest before any database access.
The journal/SQL/project/approval/empty-realm checks are preserved. No privileged
Cloud role is created to make a fixture match. `BILLING_CATALOG_DRIFT` remains.

## Artifact hashes — UTF-8 LF / committed Git blobs

The two SQL files are byte-for-byte unchanged after LF normalization:

- 0000: `2d81e512619baf1588546f7c68f4df67c932f2d0160e6243ad1252d559f9cb4e`
- 0001: `08524a5f425308928ee14b60db7c74a9093e20236fea3bfbdf92ce4f4fdaa2de`
- Ordered SQL bundle OLD = NEW:
  `4887b16b97081ac98de99ebd4d9716f5fb9abd5b6a172a5235c7f14ad097ccb2`
- Original release-catalog.json OLD = NEW:
  `95af929ee4a41adbec9f638a9d0a23dfd150e902b4aac2b662786f13170ab68f`
  (retained as provenance, not silently rewritten as a Cloud snapshot).
- release-manifest.json OLD:
  `97c26ed9dad73b7f59f799e0cc7d784dd223a98e328086b7661db6a2ac19f062`
- release-manifest.json NEW:
  `349aae7514a14736040724ac11211ab136de9bae02a5337f43c83e859dbd5f8a`

## File-by-file changes

- `migration-catalog.ts`: four-tuple expected mapping and bootstrap identity guard.
- `migration-runner.ts`: catalog SHA/mapping manifest verification; fetch actual
  bootstrap identity; use constrained comparison on apply, read-only check and
  post-COMMIT verification, preserving explicit local-test restrictions.
- `release-manifest.json`: original catalog digest and exact versioned policy.
- `catalog-bootstrap.test.ts`: positive/negative identities, tuple/option/role
  counts, ordinary grantor and owner/ACL/RLS/constraint drift, artifact tampering.
- `supabase-bootstrap.integration.ts`: fresh PostgreSQL cluster with bootstrap
  `supabase_admin` OID 10 and non-superuser `postgres` with a user-assigned OID, real migration,
  exact catalog/journal verification, real negative role/grant/ACL/RLS mutations
  and separate purchase-switch tests with zero provider calls/entitlements.
- API integration command / billing CI: run the new suite against a second
  disposable PostgreSQL service; no dependency versions or live secrets changed.

## Verification and practical limits

Local bootstrap and Supabase-shaped bootstrap are real separate PostgreSQL
17.11 clusters using the existing pinned official image. The latter genuinely
initializes `supabase_admin` at OID 10 and creates `postgres` first at OID 16384,
INHERIT/CREATEROLE/BYPASSRLS true, SUPERUSER false. No system catalogs/OIDs are
edited, no raw grantor is replaced in SQL and no restore archive is used.

New tests reproduce the automatic memberships through CREATE ROLE and compare
the actual full catalog. Modified options, ordinary grantor, missing/extra roles,
RLS/ACL and journal are rejected. Both purchase switches independently block
provider IO; initial defaults remain OFF with no Premium granted.

Payment coverage: existing 49 cases plus six new unit cases and seven real-SQL
bootstrap cases = 62 passing cases with browser-enabled acceptance. Unit tests
28; ordinary + bootstrap integration tests 29; Web client tests 3; two additional
browser cases. Original independent browser coverage uses desktop/390px/320px
with every provider/Auth request mocked.

Required root checks: 429 engine tests, 8 UI contracts, root build and Mobile Web
build PASS. TypeScript, lint and API build PASS. The existing large Web artwork
chunk warning remains a warning; no game source or bundling policy was changed.

This is **local bootstrap compatibility**, not actual Cloud migration PASS.
Supabase Cloud is PostgreSQL 17.12.0.002 with managed hooks/config not duplicated
by the stock 17.11 fixture. CI assigned postgres OID 16388; this exposed an
over-specific fixture assertion, corrected to require a user-assigned OID
(>=16384) plus the same exact role attributes. Only bootstrap OID 10 is fixed
and trusted by the mapping; no production identity or drift guard changed.
The initial CI failure remains in history. Cloud was checked read-only: empty dedicated realm,
zero Auth/billing data, bootstrap `supabase_admin`, postgres OID 16384. Full Cloud
catalog acceptance still requires the future separately approved transaction.

## Fresh approval required

The prior Owner approval binds old source SHA and must not authorize changed
checker code. After the new source/CI is reviewed, approve this new exact commit
with the **unchanged** SQL bundle hash, project `whafkpoyjevhicmsfwtr`, independent
pilot risk acceptance and purchases OFF. Only then issue a fresh <=2-hour
authorization after rechecking live empty-realm preflight. No valid execution
authorization is created by this fix task. No retry, Cloud migration, service
creation, merge, checkout, webhook change, real payment or V5 action occurred.
