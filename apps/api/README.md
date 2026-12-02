# EXE independent Billing API

This package contains only the reviewed payment pilot. It is not the gameplay
backend and must not replace `exe-staging-backend`. Source provenance:
`99aea50ab92a7c548c972bddd94d6b9c38d18428`; the release branch starts from current
main `986244606d14d15ccd6b10abe20bd64b8887a76e` to preserve Chapters 1–3.

Default: billing disabled, no credential reads or provider requests. Starting a
configured live server requires explicit deployment acknowledgement, dedicated
restricted database logins/TLS, provider configuration and initialized SQL.
Both purchase switches remain OFF until a separate live-pilot approval.

From repository root: `npm ci`, `npm ci --prefix apps/api`,
`npm ci --prefix apps/billing-web`, then build both packages. Serve with
`node apps/api/dist/apps/api/src/billing/pilot-entrypoint.js`. The optional
same-origin UI is `/billing/`; its production build is disabled without explicit
public config. See `apps/billing-web/README.md` for UI and in-memory Auth behavior.

`npm run billing:migration --prefix apps/api` defaults to read-only check or
artifact-only validation without credentials. No workflow applies Cloud SQL.
SQL proposals, their exact release catalog/hash and review-only approval
templates are under `drizzle-proposals/pilot` and `templates`.

`npm test --prefix apps/api` runs unit guards with zero provider egress.
Integration tests additionally need a disposable PostgreSQL 17 fixture with
`local_root` plus the synthetic roles created by `scripts/prepare-local-test.ts`.
Never point that helper at an existing database or Cloud. Test-only completion
controls are registered exclusively by tests, never by the runtime entrypoint.
