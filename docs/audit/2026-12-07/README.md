# Phase 0 audit and initial baseline

Status: initial discovery complete; Phase 1 local CPU baseline started. This is
not a declaration that the complete optimization project is finished.

Inspected application commit: `739af91790e0c0d02320ce9cab75a4c614cda36d`.
Inspection date: December 7, 2026, America/Los_Angeles (December 8 UTC).
The latest observed production deployment, `dpl_4eCA6yiCJg9mxMiQAUYiCiBEFJiQ`,
was READY and referenced the same commit.

## Safety and scope

- Existing user changes remain untouched in their original worktree.
- This work uses a separate feature branch and disposable local dependencies.
- Production inspection used read-only catalogs, aggregated statistics and
  configuration metadata. No member records, backup contents or secrets were read.
- No production SQL, deployment, merge, environment change, load test, statistics
  reset or Preview data replacement was performed.
- No runtime application code or database migration changes are included here.
- The repository is public. Detailed unresolved security evidence is intentionally
  retained locally under ignored `private/optimization-audit/`, not published in
  this PR. That material requires private review before any disclosure.

## Deliverables

- [Architecture and nine request diagrams](architecture.md).
- [Validated findings and implementation sequence](findings-and-plan.md).
- [Machine-readable source inventory](repository-inventory.json): routes, module
  directives/imports, named exported functions, literal query targets, migration
  checksums, test/workflow paths and locked dependency versions.
- [Node 24 local CPU baseline](stats-baseline-node24.json).
- [Node 22 comparison baseline](stats-baseline.json).
- `scripts/audit/inventory.mjs`, `synthetic-fixtures.mjs`, `benchmark-stats.mjs`.
- `test/audit-fixtures.test.mjs` validates fixture counts and determinism.

The inventory is static analysis, not a runtime trace. It does not enumerate
dynamic RPC names, anonymous/arrow exports or infer authorization from route names.
Migration checksums establish the reviewed source snapshot, not proof that every
migration was applied to every environment.

## Revalidated infrastructure

| Item | Observation | Limitation |
|---|---|---|
| Production database | PostgreSQL 17.6; us-east-2; ACTIVE_HEALTHY | Status is not an uptime/SLO measurement |
| Preview database | PostgreSQL 17.11; us-west-2; ACTIVE_HEALTHY | No Preview data was changed |
| Vercel | Next.js; Node 24.x; iad1; latest five production deployments READY | No cold/warm runtime distribution available |
| Deployment protection | SSO configured, excluding custom domains | Not proof of application authorization |
| Public schema | 25 tables, all RLS enabled; approximately 7.5 MiB including indexes | Excludes auth/system schemas and object bytes |
| Storage | Two private bulletin buckets; JPEG/PNG; 3 MiB limit | Object-level recovery not tested |
| Scheduled jobs | Two Vercel jobs; one GitHub database backup workflow | Success does not establish restore readiness |
| Plan/cost | Current bill, credits and plan not independently verified | Do not treat the prior Hobby observation as current proof |

Estimated live rows match the supplied starting report: members 132, groups 7,
attendance events 103, attendance records 4,364, audit logs 2,412, new-family
applicants 101 and prayer meetings 12. These are approximate statistics, not a
fresh full-table count.

Advisor counts also match: 8 initplan, 13 multiple-permissive-policy, 16 unindexed
FK and 10 unused-index notices; 5 RLS-without-policy, 32 anonymous definer-execute,
52 authenticated definer-execute and 1 leaked-password-protection notice.
No-policy tables can intentionally be RPC-only. Definer execution counts overlap
and do not establish exploitable vulnerabilities. Each function and policy still
needs role-aware review. Health advisor returned no findings, not an uptime claim.

## Baseline validation

| Check | Result |
|---|---|
| Clean dependency install | Passed with `npm ci`; lockfile unchanged |
| `npm run typecheck` | Passed |
| Full test suite, Node 24.23.0 | 375 passed, 0 failed, 0 skipped |
| Next production build, Node 24.23.0 | Passed; workflow compilation and type checks included |
| Default ESLint invocation | No default `eslint.config.*` or npm lint script |
| Existing explicit seasonal ESLint config over application source | 13 errors, 27 warnings; generated files excluded |
| New audit scripts/fixture test lint | Passed |
| Synthetic benchmark | Four bounded scales, three page computations, 30 samples each |

The host Node 22.7 run stalled during PGlite tests and sandboxed build; those runs
were stopped, not counted as passes. Node 24 was downloaded to a temporary npm
cache and used to match the deployed major version. No global runtime or project
dependencies were upgraded. Production build required an unrestricted local
build process; it did not deploy or connect to a database.

## Reproduce safely

Use Node 24 and a clean local worktree. No `.env` file is required for these tasks.

```sh
npm ci
npm run typecheck
npm test
npm run build
node scripts/audit/inventory.mjs
node scripts/audit/benchmark-stats.mjs
npx eslint --config eslint.seasonal.config.mjs scripts/audit test/audit-fixtures.test.mjs
```

Both audit scripts emit JSON to stdout. They do not connect to Supabase or load
credentials. The benchmark uses the existing test module loader and mocks, not a
running Next.js server. It measures `buildGlobalAppStats` only.

## Measurement limitations

The CPU benchmark uses deterministic 150/5,000, 300/20,000, 500/50,000 and
1,000/100,000 member/attendance datasets, seven roles, mixed registration states,
groups, followups and content-history fixtures. Five warmups precede 30 samples.
Each record has a unique member/event pair. It is useful for repeatable algorithm
comparisons, not a fully realistic distribution or a database benchmark.

No before/after optimization percentage is claimed: application logic is unchanged.
The JSON records p50/p75/min/max; 30 local samples do not justify production p95/p99.
Role-specific network, RLS, serialization, React, browser and external API costs
are excluded. Concurrency, TTFB, Core Web Vitals, cold starts, route payload sizes,
actual API cost and region comparisons remain unmeasured.

The historical database statistics reset at 2026-05-25 20:52:05 UTC. The heavy
members statement still has 7,326 calls, 534.097 ms mean and 3,912,791 ms total;
another variant has 45 calls and 2,040.979 ms mean. These cumulative observations
can include older code. They cannot be used as today's route latency or CPU usage.
The high authentication-index scan count is a hypothesis for repeated policy
evaluation until an isolated authenticated execution plan confirms it.

## Next decision

Review the private authorization discrepancy first. Prepare a narrowly scoped
security PR with synthetic same-group/cross-group, registration-state and audit
tests before broad query optimization. Any change to intended visibility requires
explicit agreement; any production application requires separate approval.

No sharding, Redis, new paid service, microservice or region move is justified by
the evidence collected so far.
