# Billing-only release: sales OFF

This directory is a proposal, not executable Cloud authorization. No service,
credentials, hostname, webhook or buyer has been created by this task.
Use `release.PROPOSED.json`; bind its final commit after review. It deliberately
has null values instead of fabricated billing URLs or merchant identifiers.

## Current Cloud evidence — 2026-12-02

Supabase `exe-premium-billing` / `whafkpoyjevhicmsfwtr`: ACTIVE_HEALTHY,
PostgreSQL 17.12.0.002. Read-only checks: zero migrations, zero public/billing
tables, zero Billing roles, zero Auth users, no gameplay journal. `postgres`
owns the database, is not superuser, has CREATEROLE/BYPASSRLS and required Auth
USAGE/SELECT/REFERENCES. These checks do not authorize migration.

Render workspace `tea-d9b023daeets73a1rr9g` has two Free services:
`exe-staging-backend` (Auto-Deploy OFF) and unrelated `SDN302-BE`.
There is no billing service. Connector inventory does not expose remaining
instance hours/bandwidth/build minutes or overage restrictions. Do not infer
availability from the Free labels. Owner must check Usage/Billing before creation.
Official limits: https://render.com/docs/free . Free services share workspace
hours and sleep; no uptime or zero-cost overage guarantee is made here.

Merchant/KYC/MB Bank VietQR Pro and active channel were reported by Owner.
Live channel ownership, recipient, free allowance and current webhook sharing
have not been independently verified. No merchant key has been retrieved.

## Ordered gated operations

1. Review the clean PR against current main. It introduces only billing source,
   UI and no-money CI, leaving all game/Android/PostHog files byte-identical.
   The original backend checkpoint/branch is preserved. No main merge is
   required to deploy a separately approved pinned billing branch.
2. Owner approves the exact unchanged migration bundle on the **empty dedicated
   billing project**, with independent-pilot risk acceptance (not V5 PASS).
   Read-only preflight/approval hash must be regenerated at execution time.
   The runner's default remains check; do not invent a valid execution from the
   review templates. If Auth users/public tables appear before bootstrap, stop.
3. Apply only the additive proposal, transactionally: four restricted roles,
   private `billing_pilot` schema, seven tables, RLS/ACL/FKs and two-entry journal.
   It does not change managed Auth settings/data, existing gameplay schemas or
   save formats. Verify exact catalog/journal and purchases=false, attempts=0.
   No down migration is supplied. Any failure before commit rolls back; unknown
   commit outcome requires read-only inspection, never automatic apply retry.
4. Privately provision passwords for the two restricted runtime login roles
   after separate authorization; no postgres/service_role runtime connection.
   Keep TLS verify-full with the approved pooler CA. Owner credentials belong
   only in approved secret settings/private interactive input, never chat/Git.
   Create/confirm internal Billing accounts only after the empty-realm migration.
5. Verify Render Free remaining quota and acceptable suspension behavior.
   With explicit deployment approval, create **only** the separate Free service,
   Auto-Deploy OFF, exact reviewed commit/start command. Never repurpose staging.
6. Set server config from the proposal in Render privately. Build the UI with
   the dedicated Billing **publishable** key; set no provider secret under a
   `VITE_` variable. Return origin and webhook URL must use the actual assigned
   HTTPS service host. Keep `EXE_PILOT_PURCHASES=0` AND database purchases=false.
   Missing config causes startup refusal, not an operational backend claim.
7. Verify `/health`, `/ready`, real Billing login, owner isolation, read-only
   orders/restore and blocked order creation with zero provider POSTs.
   Do not send synthetic signed fixtures to a live ledger: use the isolated
   local/mock harness for settlement/retry/duplicate tests, or separately
   approved isolated test infrastructure. A real webhook probe never grants.
8. Before registering a merchant webhook, Owner confirms no other application
   depends on this channel's current receiver and explicitly approves its change.
   Keep checkout OFF while verifying HTTPS reachability/probe acknowledgement.
9. Only after separate live-pilot approval, admit up to two **confirmed** Billing
   UUIDs, set channel/fresh permanent epoch and both purchase switches. Cap is
   two provider attempts for the entire pilot, not two attempts per retry/user.
   Owner then authorizes one user to make one 29,000 VND payment, once.
10. Reconcile the exact signed provider proof, receipt and durable entitlement;
    verify account restore, then pause new purchases. Never infer payment from
    a redirect, screenshot, PostHog, virtual balance or a client boolean.

## Recovery / rollback

- Before migration: current target contains no application/user ledger data;
  this is a new isolated schema, not a destructive migration of Production data.
- Before the first live order: do not delete schema or roles to fix a partial
  result. Inspect journal/catalog, preserve evidence, keep sales OFF.
- After any order: retain all orders/inbox/receipts/entitlements and epoch/cap.
  Roll back application code only to a compatible reviewed version; never DROP,
  truncate, reset attempts, repeat ambiguous provider POST or reassign ownership.
- If provider/DB/hosting is unavailable, show Pending and retry owner-driven
  reconciliation with backoff. Stop new purchases, keep recovery endpoints alive
  when safe. Provider status lacking settlement proof cannot grant rights.
- Backup recovery is still unverified; independent-pilot acceptance must state
  that risk. V5 is postponed, not reclassified. No refund/payment action is
  authorized by this runbook; Owner handles those through a separately approved
  procedure based on verified provider evidence.

Remaining live gates: explicit Cloud apply/deployment approval, Free quota,
private runtime configuration, confirmed buyer accounts, actual service host,
channel/webhook impact verification, then a separate real-payment approval.
