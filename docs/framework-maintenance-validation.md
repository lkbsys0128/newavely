# Framework maintenance validation

Local validation, December 8, 2026. Based on the exact-dependency declaration
branch (`369a846`); this work is not deployed to Production.

Next.js and eslint-config-next move together from 16.2.6 to 16.5.1. React 19.2.6,
Workflow 5.5.0, Supabase clients, TypeScript and application logic are unchanged.
Next's generated root-params type reference is included using the production
`.next/types` path. Its compiler/image dependencies are updated with the lockfile;
SWC helper copies are deduplicated. No forced overrides or audit auto-fixes.

References: [upstream release](https://github.com/vercel/next.js/releases/tag/v16.5.1),
[streamed not-found responses](https://nextjs.org/docs/app/api-reference/file-conventions/not-found).

## Checks

- Node 24.23.0: typecheck, 377 tests and production build pass.
- Existing Workflow integration compiles 19 steps / one workflow.
- New verification script passes ESLint.
- Local production server: home, bulletin, prayer and links return their
  configuration-safe pages; local PNG image optimization returns an image.
- Production design-preview hits the not-found boundary. Its streamed HTTP
  response can be 200; browser rendering is 404 and no fixture content renders.
- Disabled MCP POST returns 404, MCP GET returns 405, cross-origin bulletin
  cancellation returns 403.
- Local Chrome: 320/390/1440px x Korean/English x light/dark, 12 bulletin editor
  flows preserve input through preview and back. No page errors or horizontal
  overflow. Existing partial editor translations and sticky controls are unchanged.
- Reused prayer UI regression: six light/dark viewport combinations, cancellation,
  copied input retention and completed-history selection pass.

Reproduce with the local build server on 3174 and dev server on 3175:
`node scripts/audit/verify-framework-upgrade.mjs`. Set `PLAYWRIGHT_MODULE` and
`BROWSER_EXECUTABLE` if using an external Playwright runtime. Output screenshots
and JSON remain in local `output/framework-validation/` and are not committed.

## Limits and rollout

No live Supabase credentials or production data were used. These checks do not
prove OAuth sign-in, authenticated persistence, paid AI generation or a live
Workflow roundtrip. Existing mocked action tests pass, but a protected non-production
deployment and test identities are required to validate those final boundaries.
Do not enable any feature or run paid generations as part of installation.

This change needs no SQL or environment changes. Review this branch separately
from database/RLS changes. Publish and deploy only through the approved PR process;
Production still requires explicit approval. Confirm authentication, public content,
an approved reversible test write and Workflow operation in Preview before rollout.
Any rollback to a previous framework release requires reviewing its maintenance
and security tradeoffs; do not silently revert a deployed fix.

## Follow-up bounded maintenance

On a separate child branch, update only cross-spawn, brace-expansion, browserslist
and js-yaml within the versions allowed by their parents. Twelve lockfile entries
change, including browser compatibility data. Direct dependency declarations stay
unchanged; no forced major override or Workflow downgrade is introduced.

Disable Next.js `agentRules` and `experimental.agentUpgrade` so starting a local
server does not append generated instructions to the maintained project AGENTS.md.
Only the generated additions from this validation run were removed. A regression
test keeps that behavior explicit.

The child branch passes a fresh npm ci, typecheck, 378 tests, scoped lint and
production build. Framework generation still compiles 19 steps / one workflow.
Remaining transitive update constraints are recorded in the private local audit;
this is not a claim that the full dependency tree has no known advisories.
