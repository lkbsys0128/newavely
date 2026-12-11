# Validated findings and implementation plan

This is the initial report, not the final optimization report. Runtime code and
production configuration are unchanged. Security details that would expose an
unresolved issue in this public repository are maintained privately.

## Executive assessment

The existing Next.js/Supabase architecture is suitable for the measured scale.
Recent changes already added page-scoped history, attendance indexing, optimistic
updates, atomic attendance mutations and request-local auth caching. Preserve those
changes. The next performance target is the database-to-loader boundary, not a new
cache service or a rewrite of the statistics algorithm.

Security review takes precedence over performance changes. The private finding
needs a deliberate remediation and regression matrix before any policy tuning.
No production performance improvement has been demonstrated by this baseline PR.

## Findings

| ID | Priority / status | Evidence | Impact and next action |
|---|---|---|---|
| PERF-01 | P1 / confirmed current query shape; latency impact unmeasured | `src/lib/supabase/data.ts:374`, normalized historical PostgREST statement | Broad members projection with lateral nested JSON history/care reads. Compare scoped batched reads under authenticated roles in an isolated DB. |
| PERF-02 | P1 / confirmed redundant loading | `src/lib/app-page-data.ts:864`, `:917` | Root roster/groups remain broad; link requests on every page and admin feedback on every admin page. Narrow loaders without changing shared stats. |
| PERF-03 | P1 / confirmed duplicated work; cost unmeasured | `src/app/layout.tsx:29`, request-auth module, current-member loader | Layout/page overlap member context; separate middleware validation remains necessary. Measure before introducing request-only member caching. |
| PERF-04 | P1 / hypothesis | Eight initplan notices and high historical authentication-index scans | Obtain authenticated EXPLAIN ANALYZE/BUFFERS locally. No blanket helper wrapping or policy consolidation. |
| REL-01 | P1 / confirmed non-atomic provisioning shape | `ensureAttendanceEvent`, production event-date/title index is non-unique | Count + exists + insert races can create duplicates; page reads also provision events. Reproduce concurrent absence, define duplicate cleanup separately, then atomic provisioning RPC. |
| REL-02 | P1 / confirmed verification gap | Backup workflow, `docs/database-backups.md` | Latest five scheduled backups succeeded, but documented full restore failed on missing `supabase_vault`. Test an isolated Supabase-compatible restore; do not call list/decrypt checks recovery proof. |
| OPS-01 | P1 / confirmed missing gates | Only backup workflow; GitHub protection returned 404 and branch rules returned empty | Add separate CI PR and propose required checks/approval settings. Do not change repository settings in this audit. |
| OBS-01 | P1 / confirmed limited coverage | `src/lib/server-performance.ts`, two callers | Add safe allowlisted operation labels, durations, outcome, query counts and request correlation; never names/IDs/SQL/params. No production logging flag changed. |
| AI-01 | P2 / confirmed synchronous execution; failure risk unmeasured | Bulletin generation server action versus durable prayer workflow | Fault-inject timeout, cancellation and lost client connection; preserve claim/idempotency before considering a durable worker. |
| ERR-01 | P2 / confirmed output path | `formatSupabaseError` includes message/details/hint/code | Map user-facing errors to bilingual safe messages; retain sanitized correlation diagnostics. No evidence of actual private values in production logs was collected. |
| TOOL-01 | P2 / confirmed lint baseline | Explicit ESLint config, generated files excluded | 13 existing errors and 27 warnings. New audit scripts pass. Establish supported lint scope before making it a required CI check. |
| DEP-01 | P2 / confirmed manifest looseness | Requested versus locked versions in inventory | Many `latest` ranges, but `npm ci` is lockfile-pinned. Separate controlled version policy from framework upgrades. |
| INFRA-01 | P2 / configuration confirmed; benefit unmeasured | Seattle users, iad1 functions, Ohio DB; Oregon Preview | Compare matched regions with identical synthetic data before considering a region move. No latency or cost savings claim yet. |
| CACHE-01 | P2 / intentional dynamic boundary, opportunity unmeasured | Cookie-aware root, public latest-content routes, signed assets | Measure public payload/TTFB first; cache only sanitized published snapshots with publish/delete invalidation and expiry-aware images. |
| DB-01 | P2/P3 / advisor notices, not proven defects | 16 unindexed FK, 13 permissive duplicates, 10 unused indexes | Classify by actual joins/writes/constraints. Do not remove indexes or merge policies just to lower warning counts. |
| DB-02 | Review / intentional RPC-only candidates | Five RLS tables with no policies; definer execute notices | Classify grants, search_path, ownership, caller checks and output minimization per function. No-policy alone is not a vulnerability. |
| DONE-01 | Existing safeguards, not new work | Request auth cache; indexed stats; page flags; atomic/optimistic attendance; AI bounded polling | Retain and extend tests rather than duplicate prior optimization PRs. |

Priority reflects risk, not the number of advisor warnings. Detailed authorization
review is tracked privately, not disclosed in this public baseline. PERF-04,
regional benefit and caching benefit remain hypotheses.

## Performance results

Local Node 24 CPU-only measurements, unchanged application commit, five warmups,
30 samples per operation. Unit: milliseconds. No database/network/browser work.

| Members / records | Dashboard p50 / p75 | Attendance p50 / p75 | Profile p50 / p75 |
|---|---:|---:|---:|
| 150 / 5,000 | 3.766 / 3.989 | 2.524 / 2.595 | 0.150 / 0.161 |
| 300 / 20,000 | 7.926 / 7.964 | 8.965 / 9.126 | 0.279 / 0.280 |
| 500 / 50,000 | 14.887 / 15.264 | 24.019 / 24.428 | 0.488 / 0.489 |
| 1,000 / 100,000 | 28.690 / 28.943 | 52.421 / 52.897 | 0.985 / 0.996 |

These are not role-specific RLS tests. Synthetic inputs include all roles, but the
measured function computes shared stats and receives no authenticated identity.
No after/p95/p99/percentage-improvement columns are populated because no runtime
optimization or adequately sampled end-to-end measurement occurred.

The pre-existing `scripts/benchmark-app-stats.mjs` is retained: it compares output
equivalence with a previous Git revision using different 200/500-member scenarios.
The audit runner adds the requested exact record-count scenarios and sample
metadata; it does not replace the original before/after regression benchmark.

## Query efficiency baseline

| Query path | Evidence now | Before/after plan or calls saved |
|---|---|---|
| Members + history + care | Current loader matches historical lateral/JSON query shape | Not measured; no changes |
| Member context | Separate layout and page lookups visible in source | Runtime count trace pending |
| Event provisioning | One exact count + two sequential existence reads, optional inserts | Atomic alternative not implemented |
| Auxiliary reads | Link requests unconditional after primary dataset; feedback broad for admins | Page contract review pending |

No current authenticated execution plans have been collected. Production
`EXPLAIN ANALYZE`, load traffic and statistics resets were deliberately avoided.
PGlite policy reproduction cannot establish production planner/latency behavior.

## Security regression contract

Before any RLS/security PR, test anonymous, unlinked, pending, active, care,
inactive, deleted and all seven roles. Test same-group and cross-group reads and
writes, direct tables as well as RPCs, privileged aggregates, role changes and
revoked sessions. Compare app permissions with database enforcement explicitly.

Preserve latest-only anonymous public content, draft secrecy, registration
allowlists, owner-only owner changes, audit records, version checks, safe URLs,
request capabilities and current actor identity. Do not use a service-role client
to mask policy failures. Deliberate visibility changes need agreement first.

## Independent PR sequence

1. **Baseline (this PR):** architecture, snapshot inventory, deterministic fixtures,
   local benchmark and documented limitations. No migration or deployment required.
2. **Security boundary:** private finding review, minimal role/group policy and RPC
   correction, synthetic negative tests and HTTP integration on disposable Supabase.
   Keep distinct from semantics-preserving performance tuning.
3. **Instrumentation:** request-scoped spans/query counters with allowlisted labels,
   safe outcome classification and tests proving no personal data in emitted events.
4. **Database performance:** replay representative PostgREST shapes under real
   authenticated roles on isolated PostgreSQL/Supabase; compare plans at four scales;
   selectively apply initplans/indexes/policy simplification only after equivalence.
5. **Loader and attendance:** route-specific DTOs, request-local member context,
   auxiliary query elimination, atomic event provisioning; preserve common statistics
   and simultaneous per-member updates. Include 1/5/10/25/50-user bounded local tests.
6. **Frontend/public cache:** record mobile traces and network payloads, inspect
   authenticated mobile viewport behavior, profile seasonal effects, test both
   languages/themes and reduced motion. Add only measured cache/bundle improvements.
7. **AI/cron:** provider fault injection, uncertain acceptance, cancel/retry race,
   cost metadata, audit-write failures and cron idempotency. Avoid paid live AI tests
   until the bounded test scope is established.
8. **Operations:** CI, dependency policy, Supabase-compatible restore rehearsal,
   object backup plan, region comparison and Sunday incident runbook.

Each PR must state files/migrations, changed behavior, isolated test evidence,
before/after metrics when applicable, compatibility, rollout and rollback. Do not
combine the entire roadmap into one PR.

## Phase coverage

| Phase | Current state | Remaining evidence |
|---|---|---|
| 0 Repository discovery | Initial inventory and baseline complete | Detailed function-by-function security review continues |
| 1 Performance baseline | Synthetic CPU baseline only | Route traces, query count, payload, cold/warm, browser and concurrency |
| 2 PostgreSQL/RLS | Catalog/advisors/current query shapes inspected | Authenticated plans and equivalence tests |
| 3 Backend loading | Static critical paths mapped | Instrumented request counts, scoped loaders and attendance concurrency |
| 4 Frontend | Build checked, UI untouched | Mobile KOR/ENG screenshots, Web Vitals, bundle/network trace |
| 5 Caching | Existing dynamic/public/private boundaries mapped | Cache correctness/invalidation and benefit measurements |
| 6 Security | Catalog review prepared privately | Complete grants/definer/storage/action matrix and isolated HTTP verification |
| 7 Infrastructure | Regions/deployment metadata verified | Matched region benchmarks and current plan limits |
| 8 AI workflows | Durable/synchronous paths differentiated | Fault injection, resource/usage metrics and live nonproduction flow |
| 9 Scheduled jobs | Two routes/config inspected | Missed/duplicate run and partial failure simulation |
| 10 Observability | Limited spans and missing metrics identified | Redaction tests, alerts, operational metrics and SLO definition |
| 11 Cost | No new paid service introduced | Actual provider usage/bill and justified savings estimates |
| 12 CI/dependencies | Baseline suites/build/lint and settings inspected | Enforced CI policy and targeted dependency review |
| 13 Backup/recovery | Recent successes and restore gap verified | Isolated full restore, object restore, measured RTO |
| 14 Maintainability | Module/import/query inventory generated | Targeted decomposition only where subsequent changes justify it |

## Operations and costs

Latest scheduled backup observed:
https://github.com/lkbsys0128/newavely/actions/runs/47953084709
(2026-12-08 UTC). Latest five scheduled runs were successful. Weekly cron,
AES256-encrypted artifacts and 30-day retention are configured. The restore-test
input defaults to false; scheduled success therefore does not verify a full restore.
The existing runbook records a failed restore due to unavailable `supabase_vault`.
No backup artifact or production personal data was downloaded for this audit.

Current dump options omit ownership/ACLs and global role credentials. Storage
binaries, deployment secrets and external OAuth/Sheets settings need separate
recovery procedures. Proposed initial RPO: no better than seven days for the weekly
dump, worse after a failed run. RTO is unknown until a complete rehearsal succeeds;
do not promise a recovery duration. Object-storage RPO/RTO is not established.

No current OpenAI bill, credits, Vercel bill or Supabase cost has been inspected.
No numerical savings estimate is justified. New tools reuse existing dependencies;
no paid infrastructure is introduced. Keep the small monolithic architecture.

## Rollout and rollback gates

This baseline PR changes no application behavior, so it has no SQL ordering and
requires no production deployment. A public PR can trigger a Git-integration
Preview build; it must not merge without review.

For later runtime changes: pass typecheck, tests, build and applicable authorization
matrix; compare baseline metrics on the same isolated dataset/runtime; review
backward-compatible migration order; obtain explicit production approval; then
apply the reviewed sequence and observe errors, response times and access controls.

Record the previous deployment and schema compatibility before rollout. Code-only
rollback must not assume schema rollback. Never reintroduce an unsafe permission
policy merely to restore availability; prepare a safe feature-disable/forward-fix
path for security migrations. Region, credential, repository-settings and paid
service changes require their own approval.
