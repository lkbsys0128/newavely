# Public page read scheduling

## Scope

The bulletin page previously waited for public links, then current membership,
then the latest bulletin. These independent reads now share a `Promise.all` after
request authentication. Admin history still waits for a successful membership
check. Image signing still waits for the selected bulletin.

The prayer page still validates active/care membership before reading the private
table. For registered viewers, history and the selected/latest body now run
together. Creating a meeting still skips the body read. Anonymous, unlinked,
pending and inactive viewers still use only the parameterless latest-public RPC.

There is no shared cache, new SQL, service-role operation, dependency, environment
variable, write operation, markup change or new client-side JavaScript. Both routes
remain `force-dynamic`; publications are read on each request. Query counts and
payloads are unchanged. Public dates/IDs cannot request history or drafts.

## Tests

`test/public-page-scheduling.test.mjs` executes the actual server page functions
with deferred Supabase responses and checks the props passed to the reader/editor.
It covers all seven roles and four registration states, anonymous/unlinked
viewers, auth ordering, admin history, private draft separation, link failure
isolation, selected image signing, creation, pagination, missing records, database
errors, late rejected siblings and fresh publication reads.

`test/helpers/load-app-module.mjs` now compiles TSX as well as TS for these tests.
Client components are replaced by inert element names; these are server-path
tests, not browser or hosted Supabase integration tests. Existing SQL publication
and permission tests remain in the full suite.

Validation on the isolated main-based PR branch (2026-12-08, Node 24.23.0):
`npm ci`, `npm run typecheck`, all 385 test-runner cases, changed-file ESLint and
`npm run build` passed. Ten new behavioral tests cover the routes; the runner also
discovers the new fixture module. This branch is independent of other audit work.

## Reproducible experiment

Run `node scripts/audit/benchmark-public-pages.mjs` from the repository root with
baseline commit `739af91790e0c0d02320ce9cab75a4c614cda36d` available. The script
executes before/after server page functions with synthetic asynchronous delays:
membership 20ms, public links 25ms, bulletin 30ms, bulletin history 20ms, prayer
history 25ms and prayer body 35ms. It performs three warmups and 20 measured
samples per case, alternating order. It verifies identical component props and
call sets. Raw samples, source hashes and p50/p75 are stored in
`performance/2026-12-08-public-page-scheduling.json`.

This demonstrates removal of serial waits, NOT actual Supabase/Vercel latency,
network round-trip reduction, cold-start improvement or browser performance.
No production speedup percentage is claimed.

## December 10 refresh

Merged main `d4f3773` into this review branch, retaining the current editor/mobile
changes. Typecheck, **394 tests** (none skipped), all six changed code files'
lint (zero errors/warnings), and the production build passed locally.

The benchmark now accepts a full baseline SHA and output path so reruns do not
overwrite historical evidence:

```sh
node scripts/audit/benchmark-public-pages.mjs \
  --baseline d4f3773ba348ea557344bfc721f474e908d9c97d \
  --output /tmp/newavely-public-pages-2026-12-10.json
```

With the same synthetic waits, three warmups and 20 alternating samples, median
before/after durations were 58.80/31.02ms (anonymous bulletin), 103.12/53.18ms
(admin bulletin), and 85.84/59.11ms (registered prayer). Returned props and query
call sets matched. These are local synthetic timings, not production latency.

Combining this PR with #275 requires resolving the bulletin member-read conflict:
keep `Promise.all`, using `getRenderMemberRow` for its authenticated member branch.
Do not restore serial reads or remove the membership gate before private history.
The local combined suite passed **396 tests**, including both sets of access and
freshness checks. The combined branch is not a Production rollout approval.

## Rollout and limitations

Independent reads now overlap, so peak per-request database concurrency can be
higher although total reads are unchanged. Authorized reads may already be in
flight when a sibling fails; no successful page or editor is shown after failure.
Auth and membership remain request-local, with RLS as the database boundary.

Review the PR, then validate Preview with separate non-production configuration:
anonymous latest bulletin, admin date selection/draft, registered prayer history,
creation, publication freshness and error behavior. Compare correlated request
timing and pool pressure at bounded concurrency. No database migration is needed.
Production merge/deployment requires separate explicit approval. Roll back by
reverting this commit; no data or schema rollback is necessary.

Cross-request caching is intentionally deferred: signed-image lifetime, latest-only
history rules, admin drafts and publish/delete invalidation need an independently
tested cache contract before adding it. No visual changes were made, so this phase
does not claim a mobile screenshot or hosted end-to-end verification.
