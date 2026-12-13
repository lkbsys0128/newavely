# Atomic attendance event provisioning

## Scope

Independent branch based on `739af91790e0c0d02320ce9cab75a4c614cda36d`.
No Production migration, deployment, schedule, credential, or data change.
Migration 071 is independent of the reserved audit migrations 069/070.

The old automatic path counted all events, then separately checked and inserted
each of the two titles. The manual action had the same read/insert race and wrote
audit records in separate requests. The new invoker RPC serializes creation,
checks existing rows inside the transaction, and commits events and audits
together. Automatic and manual callers now use the same path.

| Existing state | Old automatic requests | New requests |
| --- | --- | --- |
| Both titles exist | 3 | 1 RPC |
| Both titles absent | 5 | 1 RPC |

The old manual path used one existence read, one insert, and one audit RPC per
new row. The new path uses one RPC. These are request counts derived from the
executed paths, not measured Production latency or billing savings.

## Preserved behavior

- Dates use America/Los_Angeles; explicit Cron date overrides remain allowed.
- The legacy empty-database bootstrap remains guarded by an existence check.
- Existing events, including historical duplicates, remain untouched.
- Missing titles are inserted; retries return no newly created titles.
- Only active/care owner/admin/leader/staff may create through user sessions.
- The creator is derived from `auth.uid()`, never a supplied member ID.
- Invoker mode retains table RLS. Pending, inactive, deleted, unlinked, ordinary
  member, welcome, assistant, and anonymous callers cannot create events.
- The existing service-role Cron can create events without impersonating a
  member. Its new audit entries have null actor identity and scheduled-source
  metadata. Audit failure rolls back the transaction for Cron as well.
- Assistant page loads no longer attempt creation, which they were never allowed
  to perform; existing attendance reads/writes and shared statistics remain.
- Cron authentication occurs before service-role client creation. Invalid
  calendar dates such as February 31 now return 400 before any DB call.

The advisory lock covers this RPC's app and Cron callers, not arbitrary direct
SQL writers or old deployments. It is not a unique constraint. During rollout,
avoid overlapping an old manual/automatic creator with the new path. Existing
duplicates require a separate, approved reconciliation of attached attendance
records; no automatic cleanup is included here.

## Verification

- PGlite: all seven roles x four statuses; deleted/unlinked/anonymous denial;
  invalid input; empty-bootstrap behavior; idempotency; existing duplicates;
  audit failure on the second title rolls back both rows and the first audit.
- Loader: assistant skips provisioning while preserving attendance/statistics.
- Request wrapper: exactly one RPC, no creator spoofing, no unsafe fallback on
  error, Pacific date boundaries retained.
- Cron: missing/wrong secret, impossible dates, leap date, explicit non-Sunday
  override, and provider/database failure never reported as success.
- PostgreSQL 17.6: deterministic old-path barrier with ten callers produces 20
  rows rather than two. New path at 1/5/10/25/50 mixed user/Cron callers retains
  exactly two events and two audit rows, including repeat requests.
- Full repository schema plus its existing audit table/function: authenticated
  and scheduled calls create four rows with four matching audits.

December 8 local validation: 381 tests pass, TypeScript and production build
pass. Changed-file ESLint has zero errors and four pre-existing unused-parameter
warnings in unrelated actions. Node 24.23.0 / locked Next.js 16.2.6; the framework
maintenance branch is intentionally not a dependency of this PR.

Run the bounded local database check with:

```sh
node scripts/audit/verify-attendance-provisioning.mjs --confirm-local
```

It uses existing Docker image `postgres:17.6`, a local Unix socket, network=none,
no host ports or mounts, a 512 MiB memory cap and disposable tmpfs data. It never
reads remote DB URLs or environment secrets. Elapsed batch time includes Docker
process startup and is not an application p95 measurement. Containers are removed
on ordinary success/failure. Inspect/remove the uniquely named test container if
the process is force-killed before cleanup.

## Approval-gated rollout

1. Review the PR and migration. Verify 071 remains unused in the target history.
2. On an approved nonproduction DB, apply 071 after the existing migrations
   through 068 (including audit table 003). Verify authenticated and service-role
   grants, missing-event creation, existing-event retry and audit rollback.
3. Obtain explicit Production approval. Apply 071 before deploying app code;
   otherwise the RPC call will fail. No unsafe client-side fallback is provided.
4. Deploy at a quiet time, check Cron and attendance page, and avoid concurrent
   use of old deployments during transition. Do not delete real attendance data
   to manufacture a test case.
5. Observe errors and duplicate event counts. Existing dates must retain IDs,
   records, reasons, creator and audit history.

Rollback: the migration is additive and can remain installed while rolling code
back. Old code reintroduces the known provisioning race, so pause overlapping
creation attempts or prefer a forward fix. Do not drop the RPC while any deployed
code depends on it, and do not remove events or audits as part of rollback.

Actual deployed Supabase Auth/PostgREST behavior and operational latency remain
an approval-gated check. No claim of Production correctness or speedup is made
from local tests alone.

## December 10 refresh

Refreshed against main `d4f3773`. Fresh typecheck, all 390 tests, production
build and targeted lint pass; four existing unused-parameter warnings remain
outside the changed action behavior. The disposable PostgreSQL 17.6 probe again
reproduces 20 rows for ten old-path callers, then confirms exactly two events and
two audits for 1/5/10/25/50 concurrent mixed authenticated/Cron callers. Repeats
do not add audits. Full schema checks retain four events/four audits across two
dates. No remote database or real attendance data was touched. Migration 071
remains an explicit pre-deployment requirement, not an applied production change.
