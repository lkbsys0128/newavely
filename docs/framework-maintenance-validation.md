# Framework maintenance validation

## December 11 refresh

Integrated main `0714a566f838001011e208fe586707d2c0984dd7` without conflicts.
Fresh Node 24.23.0 checks pass: typecheck, 453 tests (zero failures/skips),
four changed code files linted without warnings/errors, and Next 16.5.1
production build. Workflow compilation retains 19 steps and one workflow.

The local production HTTP checks and twelve Chrome editor flows pass again at
320/390/1440px, Korean/English and light/dark. Preview/back retains input;
there are no page errors or horizontal overflow. Representative 320px dark and
390px light screenshots were inspected. The servers inherited no credentials,
and the browser blocked external and write requests. The sermon-loading error
is expected in this disconnected fixture; persistence and hosted OAuth remain
unverified. The existing partial Korean field labels in English mode remain.
Next emitted a non-fatal logo image LCP loading hint; no field-performance
improvement is claimed from these synthetic checks. Both servers were stopped.

This refresh does not include the other pending PRs or change dependencies beyond
the already reviewed branch. It does not authorize a Production release, SQL,
environment changes or paid calls. Exact-pin PR #268 must not downgrade this
branch's reviewed Next/eslint-config-next versions when combined.

## December 10 refresh

Merged main `d4f3773` and repeated the checks on the current mobile editor UI.
Fresh clean install (`npm ci --ignore-scripts`), typecheck, 387 tests with no skips,
targeted ESLint and production build pass. Workflow compilation still includes
19 steps and one workflow. No database credentials or paid provider calls used.

The production HTTP checks pass for public routes, local image optimization,
disabled MCP and rejected cross-origin cancellation. The production fixture route
renders its not-found boundary rather than synthetic data. Twelve fresh Chrome
editor flows (320/390/1440px, Korean/English, light/dark) retain edits through
preview and back, with no page errors or horizontal overflow. Actual locale/theme
attributes are asserted; network and write requests outside the permitted local
read-only pages are blocked. Representative mobile screenshots were inspected.

The first browser rerun failed because it referenced the removed pre-redesign
editor class and button wording. The probe now targets the current editor and
localized accessible labels; no application behavior was changed to satisfy it.
All temporary servers were stopped. Raw screenshots/reports stay in local output/.

A fresh production-dependency audit still reports transitive advisories. This PR
is not a claim of a clean security audit. Suggested forced major downgrades or
overrides were not applied; dependency constraints require separate review.
This branch overlaps the exact-pin declarations in #268, but only this branch
advances Next/eslint-config-next and the documented bounded transitive packages.
No Production merge/deploy, SQL migration or environment change is authorized.

## Historical validation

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
