# Server performance instrumentation

## December 11 integration refresh

Refreshed against main `0714a566f838001011e208fe586707d2c0984dd7`.
Resolved layout/page-loader conflicts by keeping the request-cached member reader
and `renderSnapshot: true` inside the timing wrappers. No fresh duplicate member
query was reintroduced. The actual RSC/SDK synthetic probe now runs these wrappers
with logging both off and on: both modes make one member read per render and no
user identifier appears in captured logs.

Fresh Node 24.23.0 validation: 456 tests (zero failures/skips), typecheck, targeted
lint and Next 16.2.6 production build pass. Nine focused cache/instrumentation
tests also pass. Logging remains OFF by default; no hosted flag, data, SQL or
Production setting changed. This preserves query reuse, not a measured real-user
latency or cost improvement.

`PERFORMANCE_LOGGING=1` enables structured server logs. It is server-only and disabled
by default. This change does not enable it in Preview or Production and does not
change query selection, permissions, caching or request scheduling.

## Recorded fields

- `traceId`: random identifier for one root measured operation, not a user/session ID.
- `operation`: fixed allowlist label; unrecognized caller labels become `other`.
- `outcome`: `error` for thrown failures, truthy returned `error`, or returned
  `status: "error"`; otherwise `ok`. Errors handled inside uninstrumented work may
  not be visible at the parent level. Inspect child outcomes too.
- `durationMs`: wall-clock duration including provider/network waits, not DB CPU.
- `spanCount`, `measuredQueryCount`: root-only counts of instrumented operations.

No arguments, return values, error text, SQL, URLs, names, member IDs or tokens are
serialized. Concurrent roots are isolated with AsyncLocalStorage. Log sink failures
do not change request results. Logging disabled skips trace creation entirely.

## Coverage and limits

Measured: shared authenticated user lookup, current member resolution, navigation
member lookup, app page loaders, dashboard member/group/event queries and common
dashboard RPCs. Skipped/reused event queries and disabled role-count RPCs do not
produce query spans. Existing React request deduplication remains unchanged.
`query.navigation-member` measures awaiting the request-cached member snapshot;
it may be a cache hit and is not proof of a separate database request.

This is NOT a complete HTTP request trace: layout work can have a separate root,
and middleware, serialization, browser rendering, auxiliary loaders, service-role
fallbacks, retries and individual SQL statements are not fully instrumented.
`auth.member` can include multiple queries. Counts are measured logical calls,
not total database round trips. Parent and child durations overlap; do not sum them.

## Verification and rollout

1. Run typecheck, tests and production build with logging disabled.
2. In an approved non-production environment, enable the flag and exercise synthetic
   role-specific page visits. Confirm no personal data in logs and compare flag-off
   versus flag-on timings. Record commit, role, dataset, cold/warm state and samples.
3. Group root/child spans by trace ID and operation. Report sample counts alongside
   distributions. Do not derive p95/p99 from historical means or small samples.
4. Production enablement requires separate approval. Keep retention/access limited;
   logs add volume even though they contain no request payloads. Disable the flag
   to roll back instrumentation without a database migration.

Local tests cover opt-in behavior, exact result/error preservation, nested counts,
parallel trace isolation, redaction, returned errors and logging failures. Hosted
latency improvement is not established by these tests.

## Local validation, December 8, 2026

Node 24.23.0, synthetic tests, no environment secrets loaded:

- `npm run typecheck`: passed.
- `npm test`: passed (381 tests, including seven instrumentation regressions).
- ESLint with repository `eslint.seasonal.config.mjs`, all changed TS/TSX/test files:
  passed. The repository has no default ESLint config or npm lint script.
- `npm run build`: passed. The first sandboxed build stalled and was terminated;
  the same command outside the sandbox completed successfully.
- `git diff --check`: passed.

No hosted measurement, deployment, database migration or environment change was
performed. This instrumentation branch is independent of other audit fixes.

## December 10 refresh

Merged main `d4f3773`. Fresh typecheck, 390 tests (none skipped), targeted lint
and production build pass. Tests preserve exact results/errors, isolate parallel
trace roots, redact private values and tolerate log-sink failures. Logging
remains disabled by default; no hosted flag or environment was changed. This
refresh supplies no production timing distribution or cost measurement.
