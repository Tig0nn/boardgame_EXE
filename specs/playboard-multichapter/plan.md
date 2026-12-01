# PlayBoard multi-chapter implementation plan

Status: in progress. Last verified: 2026-12-01. Target: Mobile Web project `boardgame-exe-mobile-preview`; source branch `main` in `Tig0nn/boardgame_EXE` (`upstream`).

## Current implementation state

- Chapter 1 B18 remains on its existing route. The campaign library and chapter registry contain chapters 1–5; the registry currently exposes Chapters 1 and 2, while Chapters 3–5 remain `coming-soon`.
- Chapter 2 has a deterministic four-period startup prototype. Chapters 3–5 have prototype engines and seed tests, but they are not released in the UI.
- The shared campaign flow, session/checkpoint persistence, legacy B18 migration, Free/Pro entitlement mock, monochrome icons, and Pro detailed report panel are implemented.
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
