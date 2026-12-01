# PlayBoard multi-chapter implementation plan

Status: in progress. Last verified: 2026-12-01. Target: Mobile Web project `boardgame-exe-mobile-preview`; source branch `main` in `Tig0nn/boardgame_EXE` (`upstream`).

## Current implementation state

- Chapter 1 B18 remains on its existing route with direct Chapter 2 transition on win. Chapter 2 now runs the Mobile-Compact **Cơn Sốt Địa Ốc & Tín Dụng** game (`src/game/chapter2-realestate/` + lazy-loaded `Chapter2RealEstateScreen.tsx`: 24 tiles, 8 rounds, 5 asset types, LTV/Margin Call, legal due diligence, Sunrise Mini-boss V4, Boss 4 waves V8, win target `260M / Debt < 60% / >= 2 properties`). Chapters 3–5 have prototype engines and remain `coming-soon`.
- **3-Tab Flow & Map Hub:** Entrance (`PLAY`) → Map (`MapScreen` connects 5 islands to Chapters 1–5 with a single bottom **`Tổng quan`** button opening `GameOverviewModal`; old 3 bottom dock buttons removed) → Per-Chapter Rulebook (`UnifiedGameGuide` for Ch1, `ChapterRulebookModal` with dedicated content from `src/data/chapter-rulebooks.ts` for Ch2–5) → Gameplay (with persistent inventory `UnifiedManagementSheet` / `CampaignInventorySheet` and per-chapter rules).
- **100% Cash & Debt Carryover (`MasterSessionManager.wallet`):** Completing any chapter records 100% of remaining realized cash and debt (`recordChapterCarryover`), carried directly into the next chapter with no minimum floor.
- The shared campaign flow, session/checkpoint persistence, legacy B18 migration, Free/Pro entitlement mock, monochrome icons, Pro offline deterministic AI Companion (`src/game/chapter-coach.ts`), polished mobile-first `ChapterRunScreen`, and Pro detailed report panel (with SVG cashflow chart) are implemented.
- **Anti-cheese / Hidden internal seed policy:** Seeds and raw demand/cost percentage multipliers are strictly internal to the engine and automated tests; player-facing UIs (`ChapterIntro`, `ChapterRunScreen`, `GameSetup`) never display or accept user seeds, and every new run or replay automatically generates a fresh random internal seed.
- Mobile Vite config splits vendor libraries (`vendor-react` ~219 kB, `vendor-utils` ~2.6 kB, `vendor-model-viewer` ~1,026 kB / ~291 kB gzip) and lazy-loads multi-chapter screens (< 20 kB each) plus `@google/model-viewer` in `Character3D` so `index.js` stays under 500 kB (~412 kB). Only the lazy-loaded third-party `vendor-model-viewer` chunk exceeds 500 kB.
- Financial values and thresholds for Chapters 2–5 remain draft game-balance parameters and need owner review before a chapter release.
- Vercel Production auto-deployment was verified for `main` commit `9f6d828fa29324b65c10e1915bffe0dfd56e1c6e`. The stable domain `https://boardgame-exe-mobile-preview.vercel.app/` serves the local build's JS/CSS fingerprints. The separately listed Preview environment can remain on an older deployment; check environment and SHA before comparing screenshots.

## Delivery order

1. **Campaign foundation:** mono SVG icon library, registry for chapters 1–5, `MasterSessionManager`, compatibility migration for existing B18 saves, campaign library and Pro mock gate.
2. **Chapter 1 preservation:** wrap the existing B18 engine behind the chapter engine contract; prove rules, save/resume and visual route remain unchanged.
3. **Free chapters:** implement and simulate Chapter 2 startup unit economics, then Chapter 3 operations/demand/supply, each with four decision periods and its own pure TypeScript engine.
4. **Pro chapters:** implement Chapter 4 market crisis and Chapter 5 growth/fundraising, add AI/report entitlement boundaries, and expose mock activation only in dev/test.
5. **Sequential rollout:** work on `main`, push to `upstream`, build and QA each phase, then verify the Vercel deployment SHA and test the corresponding Production or Preview URL before calling it released. Do not push this work to `origin` or force-push.

## Release gate

Chapters 3–5 stay `coming-soon` until their engine tests, seeded balance simulation, mobile UI review, owner review of balance parameters, and all five repository quality commands pass. Chapter 2 is currently marked available, but its prototype parameters still need owner review. No payment or price is invented. Confirm the exact Vercel deployment SHA and matching app bundle; HTTP status alone is insufficient.
