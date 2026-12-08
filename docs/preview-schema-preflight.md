# Preview schema preflight

Validated December 8, 2026 against main
`739af91790e0c0d02320ce9cab75a4c614cda36d`.

## Why this check exists

A separate Supabase Preview project exists, but that does not prove a particular
Vercel Preview connects to it or that its schema matches current application code.
Read-only inspection found selected baseline objects missing in the nonproduction
database while later sermon material objects were present. Migration numbers
must not be treated as a contiguous, automatically applied sequence.

`scripts/audit/preview-schema-preflight.sql` checks 15 selected requirements:

- Exact RPC signatures, SECURITY DEFINER/INVOKER mode and execution privileges.
- Bulletin/seasonal/sermon tables, RLS enabled, expected authenticated SELECT,
  and no direct anonymous or authenticated write grants on these private tables.
- The proposed 071 attendance RPC is a separate `attendance-proposal` scope,
  not a requirement for deploying unchanged main.

The script starts a READ ONLY transaction, uses a five-second statement timeout,
reads catalogs only, never executes an application RPC, and rolls back. It returns
object names and booleans, not member rows, manuscript content, keys, function
bodies or policy definitions.

## Observed nonproduction result

| Requirement | Result |
| --- | --- |
| Selected 065 bulletin objects | Present; selected metadata checks pass |
| 066 seasonal table/read/write functions | Missing |
| 067 bulletin deletion function | Missing |
| Selected 068 sermon/generation objects | Present; selected metadata checks pass |
| Proposed 071 attendance function | Missing, expected before proposal deployment |

This is evidence about the inspected test project, not Production. No hosted
SQL migration, configuration change, data reset, AI request or sheet write was
performed. Both bulletin Storage buckets were separately confirmed private with
3 MB limits; bucket checks are not part of this catalog script.

## Run and interpret

First verify the selected Supabase project explicitly. Run the SQL through a
read-only SQL connection or the dashboard. For psql, use existing secure libpq
credentials, not a password-bearing URI in shell history:

```sh
psql -X -v ON_ERROR_STOP=1 -f scripts/audit/preview-schema-preflight.sql
```

`present=false` means an exact expected object is missing. `present=true` with
`ready=false` means its checked metadata differs. **Any failed check in the scope
being tested blocks that test.** A successful SQL exit code only means the report
ran; it does not mean all rows passed. This script does not apply missing SQL.

The report is deliberately a subset, not a complete schema or security validator.
It does not compare function bodies, RLS policy logic, columns, indexes, OAuth,
Storage signed URL expiry, current member roles or Vercel environment values.
Passing it is not permission to write, deploy, or enable AI.

## Safe continuation after approval

1. Scope Vercel overrides to the chosen validation branch, align public URL/anon
   key/service-role key to the same nonproduction project, and leave AI disabled.
   Do not reuse operational Sheets/exports for write tests.
2. Confirm the test schema again. Review 066 and 067 against existing objects;
   do not blindly replay every migration or reset the database. 066 creates a
   table and functions and is not safe to rerun unconditionally.
3. Apply only approved missing baseline SQL to the test project. Add 071 only
   when testing the attendance proposal; it must precede that app version.
4. Rerun this report and the scoped role/RPC tests, then test the exact Preview
   deployment using synthetic fixtures. Keep existing test data and record
   cleanup actions. Production remains a separate approval.

## Verification

- Read-only report executed against hosted nonproduction PostgreSQL 17.11.0.019.
- PGlite tests cover empty catalogs, missing migrations, exact overload matching,
  RLS disabled, excess grants, wrong execution mode and missing service grants.
- Applying actual 066/067 after actual 068 in an isolated synthetic fixture
  preserves existing bulletin snapshots, sermon data/revisions and generation
  results byte-for-byte at the JSON value level.
- 378 tests, typecheck, changed-file lint and production build pass.
- No application runtime, authorization rule or migration is changed by this PR.

References: PostgreSQL [catalog lookup and privilege inquiry functions](https://www.postgresql.org/docs/17/functions-info.html)
and [read-only transactions](https://www.postgresql.org/docs/17/sql-set-transaction.html).
