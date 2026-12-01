# PlayBoard multi-chapter implementation plan

Status: draft. Target: Mobile Web project `boardgame-exe-mobile-preview`; source branch `codex/b18-compact-financial-ui`.

## Delivery order

1. **Campaign foundation:** mono SVG icon library, registry for chapters 1–5, `MasterSessionManager`, compatibility migration for existing B18 saves, campaign library and Pro mock gate.
2. **Chapter 1 preservation:** wrap the existing B18 engine behind the chapter engine contract; prove rules, save/resume and visual route remain unchanged.
3. **Free chapters:** implement and simulate Chapter 2 startup unit economics, then Chapter 3 operations/demand/supply, each with four decision periods and its own pure TypeScript engine.
4. **Pro chapters:** implement Chapter 4 market crisis and Chapter 5 growth/fundraising, add AI/report entitlement boundaries, and expose mock activation only in dev/test.
5. **Preview rollout:** build each phase, push only to origin, verify Vercel deployment SHA and smoke-test the exact URL before calling it released.

## Release gate

Every chapter stays `coming-soon` until its engine tests, seeded balance simulation, mobile UI review and all five repository quality commands pass. No payment or price is invented. If Vercel does not deploy the pushed SHA, stop at the deployment gate and request project-owner setup; do not claim success from HTTP status alone.
