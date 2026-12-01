# EXE Web gameplay tracking recovery

Source reference: `d839aef33163a62d4eed68ca29893e842349c640`.
Initial baseline: `34f8f9a979b4ebe7d10d0a9c25e490a9544a0a2f`.
Final baseline: `8d6b4f18107e1b72892f94affe9d3d73ca573116`, fetched during the task when main
introduced Coffee Shop Chapter 2. Only the private recovery branch was rebased; Phát's worktree
and main were not modified.
SDK: `posthog-js` **1.455.4**, pinned in the Mobile Web lockfile. Vercel Analytics remains mounted.

## Configuration and consent

Only public capture configuration is read:

```dotenv
VITE_EXE_POSTHOG_KEY=phc_REPLACE_WITH_PUBLIC_PROJECT_CAPTURE_KEY
VITE_EXE_POSTHOG_HOST=https://us.i.posthog.com
VITE_EXE_ANALYTICS_TEST_MODE=1
```

The key must belong to US project 771278; a public key alone does not encode/prove project ownership.
Never use a personal/private API token. No real key or `.env` is included in this recovery.
No valid config means no capture. New configured users default ON; existing OFF/unknown, malformed
preferences or failed storage remain OFF. The Settings switch persists the choice without a popup.
OFF closes the capture gate synchronously, aborts an upload and deletes unsent events/anonymous ID.
Re-enabling starts a new anonymous ID and first_seen. Already received events cannot be recalled.

The previous Production build gate is retained: `VERCEL_ENV=production`,
`EXE_WEB_ANALYTICS_PRODUCTION_APPROVED=1`, and `VERCEL_GIT_COMMIT_SHA=<approved exact 40-character SHA>`.
These are build attestations, not extra public configuration or authorization to deploy.
Only that approved build on `boardgame-exe-mobile-preview.vercel.app` with TEST_MODE=0 can send
friend-mode events. Local/preview hosts and detected automation force test_mode=true.
Heuristics cannot certify a human or prevent malicious fabricated traffic.

## Event contract

The same six names and schema_version=1 remain. Common properties: platform=web, test_mode,
app_build, visit_id, first_seen, occurred_at. Transport distinct_id is a random anonymous browser ID;
event UUID is deterministic for its semantic occurrence and retained across retries. No Auth identity,
email, URL/referrer, cash, financial report, save payload or engine seed is transmitted.

| Event | Trigger |
|---|---|
| app_open | Active visit: cold_start/foreground/consent_enabled. Reload within 30 minutes reuses visit_id. |
| game_started | Explicit fresh creation only, with opaque game_id, mode and start_reason=fresh/replay. |
| lap_completed | Newly committed canonical summary/report; no backfill on resume or after opt-out. |
| game_completed | Transition into finished; outcome=victory/defeat/insolvent, canonical report count. |
| replay_started | Explicit replay from finished Result; new game ID, same enabled anonymous ID. |
| return_visit | Actual later-day activation: floor((now-first_seen)/24h), once per elapsed day. |

Chapter 1 preserves the legacy event property shape and four-lap meaning. Campaign events add the
paired `chapter_id` / `total_laps` context without introducing new event names. Current Coffee Shop
Chapter 2 uses six full laps/months and `reports[].month` / totalMonths=6. The previous Real Estate
adapter remains compatible with eight canonical `reports[].round`; other campaign adapters use
`history[].round` and their canonical totalRounds. Only safe progress indices leave these adapters.
`completed_four_laps` is true only for a completed four-round run; Chapter 2 early finish at round 4
is false, and its current full completion is completed_laps=6 / total_laps=6. A dashboard must use chapter
context rather than using the old four-lap funnel to measure Chapter 2 completion.

Session/reducer subscriptions observe committed snapshots, not React effects. Save/import/resume
never emits a new start or replays old reports. Failed/stale reducer dispatch is not a new event.
Separate fresh Chapter 1 games with the same seed get separate opaque game IDs.

## Delivery, privacy and limitations

One EXE-owned localStorage outbox: `exe:web:analytics:v1`, up to 200 events, 128 game mappings,
30-day TTL, 256 KB cap; max 20 events per send, bounded retry delay, online/activation and 15s visible
timer. SDK is lazy-loaded after gates, memory-only, with all automatic capture, profiles, replay,
surveys, remote flags and external script loading disabled. Public before_send reconstructs the
whitelist and returns null; only EXE's cancellable batch sender transmits. Requests omit credentials
and referrer, set geo-IP/profile processing disabled. Cloud IP-discard settings were not changed.

This is best-effort analytics, not a ledger or strict exactly-once transport. A lost acknowledgement
can retry the same UUID; server dedupe may be eventual. Concurrent tabs, clearing storage, private
browsing or bounded mapping eviction can lose continuity. Cross-device IDs are not natural persons.
Never add Vercel Visitors to PostHog distinct users. Historical QA remains historical QA.

## Local verification

Run from repository root:

```text
node --experimental-strip-types --test tests/web-analytics.test.ts tests/web-analytics-recovery.test.ts
```

Browser scripts `scripts/verify-web-analytics.mjs` and `scripts/verify-web-analytics-pwa.mjs` accept
only 127.0.0.1, fake key `phc_public_local_test_only`, mock ingestion and block other external requests
and external DNS. Set PLAYWRIGHT_MODULE / PLAYWRIGHT_EXECUTABLE to local tools and
WEB_ANALYTICS_QA_OUTPUT outside Git. Use WEB_ANALYTICS_QA_URL for local Vite/preview port.
The first script tests desktop and touch iPhone viewport, and `--unconfigured` tests absent config.
Its `--chapter2` mode tests a real UI month/report from the existing local DEV-only Coffee fixture.
The PWA script tests the production bundle with a real Service Worker, cached reload dedupe and
saved OFF; it mocks the Vercel platform-only script unavailable on Vite preview.
Chromium emulation is not real iPhone Safari acceptance. Return_visit uses a unit-test clock only;
real D1/D7 and actual PostHog receipt remain unverified by local mocks.

## Release gates (not executed)

1. Owner approves source publication / PR / merge separately. Review exact recovery diff against
   current main without rolling back Chapter 2 or replacing App.tsx.
2. Read-only verify Vercel Mobile project, current alias/rollback deployment, Git-disconnected status
   and the three existing public variables. Confirm the capture key is project 771278. Do not print it.
3. Only after deployment approval build the exact reviewed source with Production attestation gates;
   stage with --prod --skip-domain. Do not automatically change the LIVE alias.
4. Mock/intercept ingestion during staged automated acceptance, verify source metadata, all relevant
   chapters, Settings, save/reload/PWA and assets. Obtain separate promotion approval.
5. After approved promotion, use genuine Owner play to verify actual project events. Record actual
   previous deployment as rollback target at release time, not an obsolete historical ID.

No push, PR, merge, environment/dashboard change or deployment is authorized by these instructions.
