# Independent EXE internal checkout

This is a billing-only Web shell, separate from `mobile_app/` and the live game.
It reuses the validated API/store contract from Native checkpoint
`ae95483e5883da8b8bf17b60d08e2f42ec812d15`, without modifying Android.
The approved product is `exe_premium_lifetime`, 29,000 VND, one payment,
lifetime on the authenticated **Billing account**. No existing free feature is gated here.

## Build

Run root `npm ci`, `npm --prefix apps/billing-web ci`, and
`npm --prefix apps/api ci` using the committed lockfiles. Root provides the
Vite/TypeScript toolchain; no new backend/runtime dependency was added.

Public build variables:

- `VITE_EXE_BILLING_ENABLED=1`
- `VITE_EXE_BILLING_PUBLIC_KEY`: the Billing project's **publishable** key only.

No public payOS credential, service-role key, or gameplay Auth key is accepted.
Missing/disabled config renders a disabled page and makes no Auth/API requests.
`npm --prefix apps/billing-web run build` creates `dist/` (not committed).
The production origin comes from `location.origin`; HTTPS on a dedicated
billing host is required. The existing gameplay staging host is rejected.

`EXE_PILOT_WEB_ENABLED=1` on the billing server serves this build at `/billing/`
under a restrictive CSP. Start from the repository root; the root folder
must include `apps/billing-web/dist`. No Vercel/game deployment is involved.

## Auth and recovery

Only pre-existing, confirmed internal Billing accounts can sign in here.
The Supabase session stays in RAM; reload requires signing in again. Orders
and entitlements are restored from the server using the same owner UUID.
Closing/reloading the tab cannot lose a durable server order. This page does
not implement signup/password recovery; the existing Native Billing flow
contains those capabilities. Never create unconfirmed users or disable email
confirmation to work around delivery limits.

Opening payOS uses a new tab. Returning/resuming requests server reconciliation;
query parameters never activate Premium. Background pauses polling; foreground
uses bounded attempts/backoff. `Kiểm tra / Khôi phục quyền` allows later recovery.
After an ambiguous create, never repeat provider POST or pay a different order.
Logout aborts outstanding requests, removes displayed rights and prevents a late
callback from restoring a prior owner's rights. Account B cannot restore A's order.

## No-money acceptance

`npm --prefix apps/billing-web test` runs schema/store tests.
`apps/api/tests/independent-pilot.integration.ts` verifies the real SQL and HTTP
stack using locally signed JWTs and the official payOS SDK with mock transport.
Set `EXE_PAYMENT_BROWSER=1`, `PLAYWRIGHT_MODULE` (absolute `playwright/index.mjs`),
and `PLAYWRIGHT_EXECUTABLE` to include Chromium desktop/390px/320px acceptance.
Set `EXE_PAYMENT_EVIDENCE` outside Git for screenshots. Build the Web shell with
the clearly synthetic key `sb_publishable_public_fixture` for this test only.
The harness intercepts **every** browser request and refuses external egress;
it never opens the displayed payment link or contacts Supabase/payOS.
Mock responses are visibly labelled **TEST PAYMENT**.

Real payment, real Billing Auth/email delivery, Android OS integration and
iPhone Safari remain separately unverified. Chromium emulation is not Safari.
