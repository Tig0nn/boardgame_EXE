# EXE Payment MVP — independent internal pilot

Date: 2026-12-02 (Asia/Bangkok).

## Result

**EXE_PAYMENT_MVP_PARTIAL**: source and no-money local acceptance PASS.
Cloud provisioning/deployment and a real 29,000 VND transaction have not been
performed. This is not a claim of real payment readiness or disaster recovery.

| Gate | Result / evidence |
|---|---|
| Authentication | PASS local: signed JWT/JWKS, wrong signature/issuer, expired and missing token refused |
| Create payment link | PASS mock: official payOS SDK, server SKU/29,000 VND, verified signed checkout |
| Checkout UI | PASS Chromium: create, Pending, paid/owned, reload + login, logout/account isolation; 1280/390/320px |
| Provider webhook verification | PASS mock: official SDK; tampered signature, wrong amount/currency/recipient rejected |
| Duplicate prevention | PASS: double tap, duplicate webhook, lost create response, stable idempotency and two-attempt cap |
| Payment persistence | PASS local PostgreSQL: durable orders/inbox/receipts and a new service instance reads the same rights |
| Premium entitlement | PASS local: only verified proof commits receipt + paid order + entitlement atomically |
| Internal pilot allowlist | PASS: two server-side UUID slots; outsiders cannot create an order or read another owner's data |
| Cancellation/failure | PASS: cancelled/failed/expired never grant; Pending/review retained honestly |
| Automated E2E | PASS: real SQL + Fastify HTTP + JWT + official SDK mocked transport + compiled browser UI |
| Real payment | **NOT_TESTED**; no checkout link created with payOS live |

49 focused tests PASS: 38 backend unit/integration regressions, 8 independent
SQL/HTTP/browser tests (including the parent), 3 Web client/store tests.
Browser coverage includes nine viewport/state combinations, fully intercepted
Auth and provider traffic, no external browser egress. TypeScript, lint and
build PASS for backend/Web. Runtime dependency audits: zero known advisories
in both backend and new Web package. Chromium is not real Safari/Android OS.

Screenshot evidence is outside Git:
`C:\Users\Admin\AppData\Local\EXE\payment-mvp-fast-track-20261201\browser`.
Tests use generated local identities, synthetic keys and disposable PostgreSQL;
no real Auth user, payOS channel or account data is queried.

## Source and scope

Branch: `codex/exe-payment-mvp-fast-track`, based on backend checkpoint
`fafebdf7999cf086f379747202af1704a087c182`.
Native reference: `ae95483e5883da8b8bf17b60d08e2f42ec812d15`, unchanged.
The final local commit is available with `git rev-parse HEAD` in this branch.

- Added independent migration approval validator/template and exact empty-realm
  check; unchanged ordered SQL bundle hash
  `4887b16b97081ac98de99ebd4d9716f5fb9abd5b6a172a5235c7f14ad097ccb2`.
- Modified billing runner/CLI to accept that separate explicit approval.
  Default backup-checkpoint policy remains unchanged. RLS-hidden Auth rows now
  cause refusal instead of being mistaken for an empty project; no RLS privilege
  is granted or bypassed by that check.
- Modified billing config/service for the independent internal checkout policy;
  runtime may expose a verified checkout URL without changing `orders.released`.
  Both server + database purchase switches, ownership, proof validation and caps
  remain enforced. `paymentMode` labels mock UI **TEST PAYMENT**.
- Added optional same-origin static shell via `pilot-web.ts` and runtime wiring.
  Existing return/cancel pages now link back to that shell, without trusting
  callback parameters.
- Added `apps/billing-web/` client: fixed product/price, public-only config,
  dedicated Billing Auth, in-memory tokens, order/rights restore, bounded
  foreground reconciliation and account-change request cancellation.
  Ported API/store behavior from Native instead of adding a second payment system.
- Added focused independent-pilot tests and `scripts/qa/payment-browser.mjs`.

No gameplay, shared engine, main, `mobile_app/`, Android APK, gameplay Auth,
Cloud Save, PostHog, Vercel, Render service or Supabase Cloud changes.
No remote push/PR: this backend history is outside current main; opening a
whole-branch PR would include unrelated historical backend/game changes.
Use scoped integration after the deployment path is selected; do not merge
the old backend branch wholesale into Phát's current game source.

## V5 separation

Preserved without rewriting any prior record:

- `V5_SOURCE_REFERENCES_BLOCKED`
- `SEMANTIC_PARITY_NOT_VERIFIABLE`
- `CHECKPOINT_BLOCKED`
- `DATA_PARITY_40/40_HISTORICAL_PASS`

This pilot uses an empty dedicated realm and a separate risk-acceptance
contract. It has no dependency on data in the V5 restored target. No archive
was decrypted; no V5 container was restarted or changed. The new path does
not produce a V5 checkpoint or imply that managed Supabase Auth is recoverable.

## Shortest controlled live path — not executed

1. Approve the independent Cloud pilot release with the exact reviewed commit,
   only project `whafkpoyjevhicmsfwtr`, two authenticated buyers, two total
   provider checkout attempts, and 29,000 VND. Explicitly acknowledge that
   verified disaster recovery is still unavailable. No V5 retry is required.
2. Read-only verify the current dedicated project: no Auth users, no public
   tables, no prior billing schema/roles or gameplay journal. Run the migration
   CLI `check` using approved TLS CA/session-pooler credentials supplied privately.
   Fill a fresh, <=2-hour independent approval from the template with that
   preflight hash and commit. The template is intentionally not executable.
   Apply the unchanged additive bundle once only after approval. If connection
   or commit outcome is unknown, check read-only; never repeat apply blindly.
3. Provision only the two restricted login roles using private credential input;
   no postgres/service-role runtime credentials. Verify login/RLS using both
   owners. Enable no purchase yet. Confirm two internal Billing accounts using
   the existing email-confirmation rules; built-in Supabase email delivery is
   limited, so use supported internal recipients. Do not disable confirmation.
4. Recheck Render Free capacity and deploy a **separate billing-only** service,
   Auto-Deploy OFF. Do not reuse/restart `exe-staging-backend`. If Free quota is
   unavailable, stop rather than purchase capacity. No hosting cost is verified
   or incurred by this local task.
5. Build the Web shell with only `VITE_EXE_BILLING_ENABLED=1` and the dedicated
   project's `VITE_EXE_BILLING_PUBLIC_KEY`. Keep every payOS/DB secret server-side.
   From repo root: root `npm ci`, then API/Web `npm ci`; API `npm run build`,
   Web `npm run build`. Start
   `node apps/api/dist/apps/api/src/billing/pilot-entrypoint.js` from repo root.
   Enable `EXE_PILOT_WEB_ENABLED=1`. Do not build/deploy the game site.
6. Set the actual HTTPS billing host as `EXE_PILOT_RETURN_ORIGIN` (not a dummy
   or gameplay URL). Configure project ref, channel, a fresh permanent epoch,
   CA + restricted DB URLs and private payOS recipient/channel credentials.
   Keep `EXE_PILOT_PURCHASES=0` and database `purchases_enabled=false`.
   Set `EXE_PILOT_CHECKOUT_POLICY=independent_internal` and
   `EXE_PILOT_INDEPENDENT_APPROVAL=owner-approved-two-buyer-independent-pilot`
   only for the approved pilot. Live bootstrap also requires its existing
   `EXE_PILOT_DEPLOY_APPROVAL=owner-approved-pilot-deployment` guard.
7. After explicit Cloud approval, register the real payOS webhook at the actual
   billing host `/v1/billing/webhooks/payos`. Verify its official signed probe;
   probe cannot grant entitlement. Do not invent a payOS sandbox.
8. Verify `/health`, `/ready`, login, read-only entitlement restore, HTTPS/CSP,
   owner isolation and no purchase while the switch is OFF. Confirm native
   account/project compatibility separately before enabling a Native client.
9. Only with Owner's real-payment approval: configure exactly two allowlisted
   confirmed UUIDs/epoch/channel and enable both purchase switches. First user
   creates one order, pays **once**, returns and observes server-verified rights.
   Record proof/order/receipt IDs privately; no PostHog event implies revenue.
10. Pause new purchases after the planned transaction(s), preserving webhook,
    inbox and account-driven reconciliation/entitlement restore. Keep ledger on
    PostgreSQL, never Render filesystem. Pending without proof stays Pending.
    Support investigates provider evidence; no manual client boolean or direct
    entitlement insert. Refund/revocation is a separately approved audited action.

Before enabling purchases, Free quota, actual billing hostname, private server
configuration, managed Auth delivery and real webhook reachability remain live
gates. They are configuration/approval work, not another backup parity audit.
