# New-family synchronization reliability

Independent branch based on `739af91790e0c0d02320ce9cab75a4c614cda36d`.
No migration, schedule, credential, Production data, or deployment change.

## Confirmed issue and change

The scheduled route awaited audit insertion but ignored its returned `error`.
It could therefore return HTTP 200/`ok: true` when the data upsert had succeeded
but its audit had not. The route now returns HTTP 503 with a safe stage code:

- `sync_failed`, `dataSynced: false`: synchronization did not return successfully.
- `audit_write_failed`, `dataSynced: true`: data sync completed, audit did not.

Raw database/Google errors and source content are not returned. Authentication
still occurs before constructing a privileged client. No automatic retry is
added. `dataSynced: false` is not a proof of rollback: a lost acknowledgement
could leave the database write outcome uncertain.

The sync helper now requests `count=exact` on the upsert without `.select('id')`.
It no longer downloads one unused applicant ID per row. Exact count and the
existing fallback count semantics are preserved. This reduces returned payload,
not query count; no Production latency or cost saving is claimed.

## Evidence

- Repeated synthetic sheet sync has one stable source key per sheet/row.
- Payloads omit app-managed status, expected group, converted member, and
  conversion date, preserving those values on updates.
- Empty or unreadable sheets do not delete rows; upstream/DB failures are not
  treated as successful syncs.
- Wrong/missing Cron credentials create no service-role client and perform no
  sheet/database work.
- Audit rejection and thrown audit errors yield the partial-completion response;
  success is returned only after the audit completes.
- The actual installed Supabase client sends `count=exact`, no `select` query,
  and no `return=representation` preference.
- Disposable PostgreSQL 17.6 + PostgREST 13.0.7 with the actual 027 migration:
  two real SDK upserts returned empty bodies and correct counts, retained one
  applicant, updated sheet memo, and preserved managed status/group/conversion.

Run: `node scripts/audit/verify-new-family-sync.mjs --confirm-local`.
The script uses synthetic rows/JWT, no remote DB or real Google Sheet, and removes
its local containers/network. Only the API port is published to loopback; the
database has no host port. Container limits are 512/256 MiB and one CPU each.

December 8 checks: 380 tests, typecheck, changed-file ESLint, and production build
passed using Node 24.23.0 and the existing lockfile.

## Limits and incident handling

Upsert and audit remain separate transactions. Do not claim that an audit failure
rolls data back. For `audit_write_failed`, inspect the authorized audit view and
sync state before retrying. Repeated same-row upsert is safe for app-managed fields
but still updates sheet-owned fields and timestamps. A changed/reordered sheet or
two overlapping different snapshots can have different effects.

The existing source key includes the row number. Reordering/deleting form-response
rows and old/new snapshot overlap are not solved here; changing identity requires
a migration/reconciliation plan, not an automatic switch. The existing `memo`
column remains sheet-owned; administrative memo separation is a distinct change.
No real applicant data was inspected for this verification.

Review before merge. After explicit deployment approval, check next authorized
scheduled/manual sync and audit outcome without force-running Production now.
Code-only rollback needs no SQL rollback, but restores the known false-success
behavior. No new paid infrastructure or monitoring integration is introduced.

## December 10 refresh

Merged main `d4f3773`. Fresh typecheck, all 389 tests, targeted lint and production
build pass. The actual Supabase SDK / disposable PostgreSQL 17.6 / PostgREST
13.0.7 probe passed again: two upserts, both response bodies empty, one retained
applicant, and app-managed fields preserved while sheet memo updates. Temporary
containers/network were removed. No real sheet, applicant or production write.
Partial data/audit success remains explicit, not transactional rollback.

## December 11 merge verification

Integrated main `be9ef66`, including PR 276, without conflicts. Clean locked
installation on Node 24.22.3, typecheck, all 449 tests (no skips), changed-file
lint (four files, no warnings), and production build passed.

The actual Supabase SDK / disposable PostgreSQL 17.6 / PostgREST 13.0.7 check
passed again: two upserts returned empty bodies and correct counts, retained
one applicant, preserved managed fields, and updated the sheet-owned memo.
The temporary containers and network were removed and their absence checked.
The local production-mode Cron endpoint returned 401 for a request without
authorization; the temporary application server was stopped afterward.

No real Google Sheet, applicant, hosted database, Cron schedule, credentials or
environment settings were changed. No Production sync was force-run. The next
normal authorized sync still needs operational observation of data and audit
outcomes; separate upsert/audit transactions and row-number identity limitations
are unchanged.
