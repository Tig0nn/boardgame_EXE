# EXE PostHog recovery — local handoff

**Verdict: EXE_POSTHOG_RESTORE_LOCAL_PASS**

Date: 01/12/2026, Asia/Bangkok. Scope: local source and mocked QA only, issue #21.

## Source and provenance

- Branch: `codex/exe-web-posthog-recovery`.
- Worktree: `C:\Users\Admin\.codex\worktrees\exe-web-posthog-recovery\xoay-vong-tien-lui`.
- Verified previous implementation: `d839aef33163a62d4eed68ca29893e842349c640`, branch/worktree
  `codex/exe-web-posthog-live-release`. Its six analytics modules, tests and browser harness were read.
- Initial main/LIVE investigation baseline: `34f8f9a979b4ebe7d10d0a9c25e490a9544a0a2f`.
- During implementation remote main advanced to **`8d6b4f18107e1b72892f94affe9d3d73ca573116`**.
  That commit introduces Coffee Shop Chapter 2 with six complete laps/months. The private recovery
  branch was rebased onto it and tracking adapted. No worktree of Phát or remote branch was modified.
- Final tested runtime source commit: **`b8dcb88217f2eb18a5703e35534c289e7f77b7fe`**.
  This handoff is a separate documentation-only commit after that code commit.

This restores the missing integration, not the old Web app. It does not attribute removal of tracking
to Phát: the earlier verified implementation was on a separate branch and absent from the main baseline.

## Changes

Runtime source/test diff: 19 files, 1,179 insertions / 8 deletions against final baseline; this report
adds one documentation file. Existing dependency versions/resolved URLs/integrities are unchanged.
The lockfile adds only PostHog and its dependency graph / corresponding npm peer metadata.

Paths below are relative to the worktree root above.

| File | Purpose |
|---|---|
| mobile_app/package.json | Exact posthog-js@1.455.4 pin from the verified implementation. |
| mobile_app/package-lock.json | SDK dependency lock; no wholesale old lockfile replacement. |
| mobile_app/src/main.tsx | Start singleton analytics before React; retain Vercel Analytics/PWA. |
| mobile_app/src/App.tsx | Small fresh/resume/replay and committed chapter transition hooks. |
| mobile_app/src/components/SettingsModal.tsx | Persisted accessible ON/OFF switch and short disclosure. |
| mobile_app/vite.config.ts | Retain explicit release SHA/approved Production build gate. |
| mobile_app/src/analytics/config.ts | Validate three public variables, host and test-mode gates. |
| mobile_app/src/analytics/core.ts | Anonymous identity, visit lifecycle, durable bounded queue/dedupe/retry/revoke. |
| mobile_app/src/analytics/posthog.ts | Lazy SDK, whitelist-only cancellable batch sender; no automatic capture. |
| mobile_app/src/analytics/runtime.ts | Idempotent startup, foreground/online/storage listeners. |
| mobile_app/src/analytics/schema.ts | Existing six-event whitelist; optional canonical chapter/total context. |
| mobile_app/src/analytics/session.ts | Observe accepted Chapter 1 session snapshots without changing dispatch. |
| mobile_app/src/analytics/chapters.ts | Canonical Coffee/legacy Real Estate/campaign report adapters; no financial payload. |
| tests/web-analytics.test.ts | 13 recovered identity/consent/delivery/canonical Chapter 1 regressions. |
| tests/web-analytics-recovery.test.ts | 7 startup/Chapter 2 mapping/dedupe/fail-open regressions. |
| tests/helpers/web-analytics-game.ts | Legal deterministic local game commands for test fixtures only. |
| scripts/verify-web-analytics.mjs | Mock desktop/touch browser acceptance, absent-config and Coffee modes. |
| scripts/verify-web-analytics-pwa.mjs | Real local production Service Worker, cached reload and saved OFF. |
| mobile_app/WEB_ANALYTICS.md | Current config/event/privacy/release contract and limitations. |
| mobile_app/WEB_POSTHOG_RESTORE_HANDOFF.md | This report. |

No entire old App.tsx/Settings was copied. An inverse-hook audit reconstructs final-baseline App.tsx
exactly after removing analytics-only lines/wrappers. No differences under shared `src/`, native,
backend or `.github`. Coffee source/UI, monetary formulas, market, RNG, actions and save format remain
byte-identical to final main baseline. Settings is the only visible UI addition.

## Tracking correctness

The six event names and legacy Chapter 1 properties remain unchanged. Existing anonymous identity,
visit and semantic UUID rules remain; OFF is preserved across refresh/update. No valid config or
failed/malformed storage means no capture; gameplay continues. No consent popup is added.

Two compatibility fixes were reproduced with failing tests before correction:

1. A fresh-game action while asynchronous analytics initialization is pending previously lost its
   event. It now waits on the serialized initialization lane; saved OFF still blocks it.
2. The old adapter only accepted laps 1–4. Campaign events now carry paired chapter_id/total_laps.
   Current Coffee uses committed reports[].month / totalMonths=6. Prior Real Estate remains compatible
   with eight canonical reports[].round. Restored reports are baseline, not backfilled events.

Chapter 2 ending at month 4 is **not** completed_four_laps=true. Current full Coffee completion is
completed_laps=6, total_laps=6; the old four-lap dashboard funnel alone cannot measure its completion.
No dashboard was changed. Result replay creates a new game ID; resume does not emit game_started.

## QA

All ingestion was mocked with `phc_public_local_test_only`. External requests and DNS were blocked.
The real pinned SDK was exercised in-browser; mock receipt is not actual PostHog Cloud receipt.

| Check | Result / evidence |
|---|---|
| SDK initialized | PASS — real SDK, intercepted whitelist-only batch. |
| app_open | PASS — one opening per visit; cached reload does not duplicate. |
| game_started | PASS — actual UI creation; saved-game resume does not count a new game. |
| lap_completed | PASS — Chapter 1 UI summary; Coffee UI month/report; canonical full Coffee 1–6 and legacy 1–8 tests. |
| game_completed | PASS — actual Chapter 1 Result UI and canonical chapter result tests. |
| replay_started | PASS — actual Result replay UI, one event and a fresh game ID. |
| return_visit | PASS local contract — actual elapsed-day rule via test clock; no fabricated Cloud retention. |
| Dedupe/ordering | PASS — StrictMode/reload, stable UUIDs, duplicate transition, restore baseline. |
| Offline/retry/revoke | PASS — failed mock network preserves UUID; reconnect sends queued event; OFF aborts/deletes queue. |
| Settings / saved OFF | PASS — desktop/touch and production PWA cold reload. |
| Missing configuration | PASS — no events, offline gameplay and save/reload on both viewports. |
| Chapter 1 | PASS — tracked/untracked accepted state transitions match; UI roll/animation/decision/Result/replay. |
| Current Chapter 2 Coffee | PASS — desktop/touch actual first monthly report plus six-lap canonical reducer parity. |
| TypeScript / production build | PASS — Mobile Web npm run build; configured and unconfigured builds. |
| Lint / syntax / diff check | PASS — changed TS/TSX and browser scripts; git diff --check. |
| Secret/scope scan | PASS — no credentials, env files, captures or build artifacts in source diff. |

Final focused run: **39/39 PASS** = 20 analytics tests + 19 relevant Mobile session/save/chapter
regressions. Command:

```text
node --experimental-strip-types --test tests/web-analytics.test.ts tests/web-analytics-recovery.test.ts tests/mobile-integration.test.ts tests/multichapter-session.test.ts tests/core-mvp-save.test.ts tests/chapter-rulebooks.test.ts
```

Build emits the existing large model-viewer chunk advisory. The lazy PostHog chunk is approximately
126 KB gzip. No unrelated optimization/refactor or large stress/backend suite was run.

Browser evidence outside Git:
`C:\Users\Admin\AppData\Local\EXE\web-posthog-recovery-20261201\`

- `final-stable\BROWSER_QA.json` and desktop/iPhone viewport screenshots: both PASS, runtime errors [].
- `coffee-main\BROWSER_CHAPTER2_QA.json`: both PASS, canonicalFirstReport=true, totalLaps=6.
- `final-pwa\PWA_QA.json`: production bundle, real Service Worker, cached dedupe/saved OFF PASS.
- `unconfigured\BROWSER_UNCONFIGURED_QA.json`: both PASS on initial baseline; final code preserves this gate.
- `SCOPE_AND_SECRET_CHECK.json`: App inverse-hook equivalence, pinned dependency and unchanged protected-path evidence.

An earlier browser rerun overlapped Vite HMR during source adaptation and did not complete; the
subsequent frozen-source `final-stable` run passed both viewports. Harness fixes wait for real
hit-testing rather than synthetic clicks through exit overlays or waiting forever for floating
buttons to become geometrically stationary. The local production PWA test stubs Vercel's platform
script because Vite preview otherwise returns SPA HTML for that platform-only endpoint.

## Safety and remaining release gates

- No Git push, PR, merge, deployment, Vercel env/alias change or PostHog Cloud/dashboard write.
- No synthetic event sent to PostHog Production. No private token/public project key was read.
- No Android/APK/device, backend, Supabase, Render, payOS or gameplay save of a real user was touched.
- Remote main advanced independently during this task; no claim that the remote SHA remained fixed.
- Actual Production tracking, real iPhone Safari, actual project-key ownership/Cloud receipt and real
  D1/D7 retention remain **NOT VERIFIED** by this local task. Anonymous browser IDs are not natural
  person counts; best-effort UUID dedupe is not a financial exactly-once guarantee.

Next Owner approval: publish this reviewed source via branch/PR, then separately authorize staged
Vercel deployment with --prod --skip-domain and intercepted acceptance. Recheck current main,
project/env, LIVE alias and rollback target first. Production promotion and a genuine Owner
playthrough to verify Cloud events require release approval. **Stop before all remote writes.**
