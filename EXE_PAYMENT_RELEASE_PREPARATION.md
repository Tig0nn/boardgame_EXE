# EXE Payment MVP release preparation

Date: 2026-12-02, Asia/Bangkok. Verdict: **EXE_PAYMENT_RELEASE_PREPARATION_PARTIAL**.

## Source / publication

Implementation reference: `codex/exe-payment-mvp-fast-track`,
`99aea50ab92a7c548c972bddd94d6b9c38d18428`, clean and preserved.
Current main: `986244606d14d15ccd6b10abe20bd64b8887a76e`, including Phát's
Chapter 3 and Vietnamese typography/inventory updates.

The reference branch has 606 changed files against main's merge base. Publishing
that history as a main PR would include unrelated old backend/game work.
Review candidate `codex/exe-payment-release-review` therefore starts directly
from current main and ports only the billing dependency closure and checkout UI.
It contains no gameplay server routes, Cloud Save or old backend migration chain.
Original branches/worktrees are retained; no rebase, force-push or main merge.

48 copied source/test/reference files are byte-identical to the reference.
Adaptations: standalone API package/scripts/lockfile/TS build boundaries, a local
Fastify `billingOwner` type augmentation, billing-only README, scoped Node lint
globals, new isolated CI fixture/workflow and this release proposal/runbook.
Provider SDK/runtime versions are unchanged. Original payment SQL/catalog hashes
are unchanged. All `mobile_app`, `src`, `api`, main package/lockfile and Vercel
configuration files are unchanged. The old handoff is preserved as historical
implementation evidence, not current publication/deployment status.

## Acceptance

| Gate | Status |
|---|---|
| Source provenance / gameplay separation | PASS |
| Payment tests | PASS local: 49 tests including browser coverage |
| GitHub PR/CI | See linked PR and workflow checks; record final status after publication |
| Billing migration | NOT_APPLIED; read-only Cloud preflight + local rehearsal PASS |
| Backend configuration | NOT_READY: no billing service, actual host or runtime secrets provisioned |
| Frontend checkout | PASS local Chromium desktop/390/320; not live/Safari acceptance |
| Server-side allowlist | PASS local: two slots and two total provider creation attempts |
| Checkout disabled by default | PASS: disabled profile and both purchase switches OFF |
| Webhook signature / duplicate/idempotency | PASS local official SDK with mock transport |
| Durable payment state / atomic entitlement | PASS local PostgreSQL, rollback/reconciliation/restart |
| Production billing deployment | NOT_DEPLOYED |
| Real 29,000 VND transaction | NOT_TESTED |

API unit tests 22 PASS; SQL/HTTP integration tests 22 PASS; Web tests 3 PASS.
The browser-enabled independent suite adds two cases to that set: 49 total.
TypeScript, scoped/global lint, API/Web/root build and dependency audits PASS.
Every browser Auth/provider request was mocked; no real provider order, account
creation, webhook registration or Cloud ledger event was produced.

## Cloud facts verified read-only

- Supabase `whafkpoyjevhicmsfwtr`: correct name, ACTIVE_HEALTHY, PostgreSQL
  17.12.0.002. Tri's Org plan verified Free. No Auth users, public/billing tables,
  billing roles, billing migrations or gameplay journal. Required managed
  migration principal privileges verified; no password/secret was read.
- Render confirmed workspace: two Free services, no billing service.
  `exe-staging-backend` Auto-Deploy OFF; no existing service was altered.
  Remaining shared hours/bandwidth/build quota and no-charge overage controls
  are NOT_VERIFIED by connector inventory.
- Mobile Web Production before publication: `dpl_HhirKHx82gdhmqqTXp8Pjz1uMu4v`,
  source `986244606d14d15ccd6b10abe20bd64b8887a76e`. No deployment/alias/env
  mutation is part of this task; automatic PR Preview is permitted by Owner.
- payOS active merchant/MB Bank/channel is Owner-reported. Current recipient,
  credential/channel binding, shared webhook impact and free allowance still
  require the official merchant UI/private configuration path.

## Direct next gates

1. Review PR/CI; no main merge is performed here. There is no need to merge old
   backend history or resolve V5 to continue this independent pilot.
2. Owner explicitly approves the reviewed additive bundle on the empty dedicated
   billing project and restricted runtime credential provisioning. Fresh check,
   source/SQL/preflight hash binding and independent-pilot risk acceptance are
   required. No executable approval has been created by this preparation task.
3. Confirm Render remaining Free quota/overage behavior; approve creation and
   deployment of only the proposed billing service with Auto-Deploy OFF and both
   checkout switches OFF. Add private credentials only in the approved secret
   interface. Missing credentials/host is a real configuration blocker, not V5.
4. Confirm internal Billing email recipients, buyer UUIDs and actual HTTPS host;
   verify health/auth/DB/checkout-OFF on that host. Confirm merchant receiver
   sharing before separately approving any webhook registration.
5. Only then approve enabling one buyer for **one 29,000 VND real payment**.
   Do not infer live receipt or entitlement acceptance from local/mock PASS.

Exact config names, proposed Free-service build/start commands, default-OFF
values and non-destructive recovery procedures are in `deploy/billing/`.
V5 statuses remain BLOCKED/NOT_VERIFIABLE; no archive/Restore action occurred.
