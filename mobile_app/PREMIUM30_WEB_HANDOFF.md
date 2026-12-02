# Premium 30-day Web integration

Base: `origin/main` e32775a1f2330c5a243ad71aafcc3dbb6379b2b9.
Selected source: 7a91b6c11da27646c864cdd2936499c64479ff72.
The source branch is published separately. This PR does not merge the legacy
Lifetime backend, recovery scripts or old payment evidence into main.

One SKU: `exe_premium_30d`, 29,000 VND, 720 hours from verified settlement,
no subscription/automatic renewal. No 2,000 VND offer. The old paid order,
its orderCode/link and `billing_pilot` records are never modified or reused.

## Implemented source

- Settings shows Free/Premium, backend remaining quota, expiry, login/logout,
  pending payment and verified existing checkout. Checkout stays locked when
  config/provider/backend is unavailable or purchases are OFF.
- Supabase email/password uses the dedicated billing realm, not game Auth.
  Google is not simulated: read-only public Auth settings reported Google OFF
  and email ON on 2026-12-02. No Auth setting/user has been changed.
- Same-origin `/api/premium30/*` forwards only allowlisted paths to the actual
  Render billing hostname. It defaults OFF unless `EXE_PREMIUM30_WEB_ENABLED=1`.
  Client needs only `VITE_EXE_BILLING_PUBLIC_KEY` (publishable key).
- Legacy `/api/pro/*` endpoints return 410; Web no longer creates SePay/Casso/
  Upstash orders or restores Pro by editable local license/order code.
- Free play needs no login. Guest What-if quota is server stored and bound to
  an HttpOnly/Secure signed cookie. No anonymous Auth user is created.
  Guest identity is browser-scoped: clearing cookies/new browsers can reset it;
  this is not a guaranteed per-human quota, and no fingerprint/IP is stored.
- Authenticated quota is per Billing account/day, Vietnam midnight. A request
  ID is bound to the server-computed input fingerprint; conflicting reuse fails.
- The non-trading Chapter 1 event dialog offers immediate What-if previews.
  Backend validates the log and uses the unchanged canonical `decide()` engine.
  It never dispatches to the live session or persists game/financial payloads.
  This is an immediate decision preview, not a full-game forecast or a new
  simulation UI for every Chapter 2–5 decision.
- Chapter 4–5 selection/start/resume reauthorizes with backend; progression and
  all existing chapter engines/screens are retained. Client caches/local tier
  do not grant server rights. Downloadable local engines/assets are not DRM.

## Verification and release boundaries

Focused client/account/progression/Chapter 4–5 tests, backend signed-mock SQL
integration, TypeScript and Web build are run locally. Browser smoke uses only
mock Auth/API and blocks external analytics ingestion. This does not verify
real Google login, a new real payment, real Safari or Cloud Premium receipt.

**Production is BLOCKED intentionally:** the current Render `/v1/premium30/access`
returned 404. This PR ports the local-only guarded staging service; it does not
pretend that service supports an approved live runtime yet. Before release:

1. Review/approve a live runtime and the separate additive `premium30` SQL
   proposal (10 RLS tables), restricted login provisioning, migration journal
   and final catalog/manifest. No proposal has been applied to Cloud.
2. Approve deployment of that exact backend candidate with purchases OFF,
   TLS verify-full, private payOS config/VA policy and guest-signing secret.
   Preserve the existing merchant receiver and old ledger; receiver changes,
   if needed, require separate approval.
3. Approve Web public-key/proxy configuration and Web deployment. This task
   pushes source and creates a PR only; it does not change Vercel/Render env.
4. Verify real email login A/B, cookies/quota and rights restoration. Google
   additionally requires Owner OAuth/provider/redirect configuration.
5. Obtain separate approval before allowlisting a buyer, enabling both purchase
   switches or creating any new **29,000 VND** order. No live test is authorized
   or performed here. Do not merge/deploy this PR as a complete live release.
