# Multi-chapter delivery status

Last verified: 2026-12-01
Work branch: `main` on `https://github.com/Tig0nn/boardgame_EXE.git`
Mobile production alias: `https://boardgame-exe-mobile-preview.vercel.app/`

## Implemented

- [x] Draft GDD, PRD, screen contract, and interaction flow for chapters 1–5. These remain drafts pending owner review of balance values.
- [x] Add five-chapter registry, `MasterSessionManager`, tier/checkpoint persistence, and legacy B18 save migration.
- [x] Add chapter library, intro, shared run/report/result flow, paywall mock, and Pro entitlement checks.
- [x] Add monochrome SVG icon components using `currentColor`.
- [x] Preserve Chapter 1 B18 as its existing separate game flow.
- [x] Replace Chapter 2 prototype with **Cơn Sốt Địa Ốc & Tín Dụng** Mobile-Compact (24 tiles · 8 rounds · 4 zones · LTV/Margin Call · 5 legal grades · 24 event cards · NPC scenes · Sunrise Mini-boss V4 · Boss 4 Waves V8 · `Chapter2RealEstateScreen` 7×7 perimeter board + 4 one-thumb tabs + Pro AI Coach; win goals `≥ 260M`, `Debt/Assets < 60%`, `≥ 2 properties`).
- [x] Implement prototype engines and four-period seed tests for Chapters 3–5. They remain `coming-soon` in the registry and are not exposed as released gameplay.
- [x] Implement 3-Tab flow: Entrance (Play) → Map (5 islands mapped to Chapters 1–5, single bottom `Tổng quan` dock button opening `GameOverviewModal`) → Per-chapter rulebook auto-show on entry (`src/data/chapter-rulebooks.ts` + `ChapterRulebookModal`).
- [x] Implement persistent cross-chapter inventory (`CampaignInventorySheet` + Chapter 1 `UnifiedManagementSheet` carryover notice) and 100% exact Cash & Debt carryover across chapters (`MasterSessionManager.wallet` + `extractChapterOneCarryover`).
- [x] Implement Pro offline deterministic AI Companion (`src/game/chapter-coach.ts`) with pre-decision risk tags & trade-offs and end-of-chapter strategy summary for Chapters 2–5.
- [x] Enforce hidden auto-random internal seeds (anti-cheese): remove player seed UI from `ChapterIntro`, `ChapterRunScreen`, `GameSetup`, hide raw `%` demand/cost multipliers, and auto-generate fresh random internal seeds on every start/replay.
- [x] Polish mobile-first `ChapterRunScreen` (4-step progress, 3 primary KPIs + collapsible details, `.is-danger` highlight, SVG cashflow sparkline in Pro report) and optimize `mobile_app` bundle splitting (lazy campaign screens & modals + lazy `@google/model-viewer` in `Character3D` + Vite `manualChunks`; `index.js` ~415 kB, `vendor-react` ~219 kB, feature chunks < 20 kB; only lazy-loaded third-party `vendor-model-viewer` ~1,026 kB / ~291 kB gzip exceeds 500 kB).
- [x] Add deterministic 100-seed samples for each prototype engine and campaign checkpoint validation.
- [x] Add Pro-only detailed period reports and extended AI Companion gate; Pro mock remains dev-only.
- [x] Pass the required checks on the current application code: 396 unit tests, 8 mobile diagnostics + mobile-build shared-React check, web build, mobile build, and lint.
- [x] Verify Vercel Production deployment for commit `9f6d828fa29324b65c10e1915bffe0dfd56e1c6e`; GitHub reports Vercel success, and the stable mobile alias serves the same JS/CSS fingerprints as the local mobile build.

## Remaining before each chapter release

- [ ] Owner review of draft financial parameters and win thresholds; no real-market forecasts are used.
- [ ] Manual gameplay and mobile layout review at 320/390/430 px and 1080 × 2400 design size.
- [ ] Complete chapter-specific balance, edge-case, and accessibility review before changing its registry status from `coming-soon`.
- [ ] Release Chapter 3, then 4 and 5 sequentially after their own QA gates pass.
- [ ] Keep Vercel Production and Preview environments distinct when reporting deployments. The Preview deployment list may show an older SHA while the stable production alias serves the current `main` deployment.

## Open product decisions

- [ ] Pro price and actual payment provider are undecided; preview does not collect payments.
- [ ] Detailed report and extended AI Companion rights are defined for Pro; their full product behavior still needs owner review.
