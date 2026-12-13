# Preview schema preflight

## December 11 readiness follow-up

Refreshed against main `0714a566f838001011e208fe586707d2c0984dd7`.
The catalog check now requires schema USAGE for the expected callers, in addition
to table/function privileges. Previously, object grants could appear ready even
when the required role could not access the containing schema. Anonymous schema
access is required only for intentionally public RPCs; service-role schema access
is checked where that caller is required. No grants are added by the script.

Nine focused tests and 458 repository tests pass with no failures or skips;
typecheck and changed-file lint pass on Node 24.22.3. A fresh Next.js 16.2.6
production build passes on the project's Node 24.23.0. Tests revoke/restore
schema USAGE only in disposable PGlite fixtures. The 28 metadata requirements
remain unchanged in number. Missing objects/roles still fail closed.

This is a catalog readiness improvement, not an authorization policy audit,
PostgREST schema-cache test, or hosted browser acceptance. A fresh catalog-only
READ ONLY transaction on the confirmed `newavely-preview` project returned 27/28
ready checks. The existing attendance direct-write prerequisite remains absent,
as intentionally retained in the earlier review. No grant was added to make the
report green. The test project reports PostgreSQL 17.11; local recovery checks
use 17.6, so those environments must not be described as identical.

No Production change, role grant, member-data read, or paid provider request was
performed. The read-only transaction rolled back without calling application RPCs.
See [Supabase schema access documentation](https://supabase.com/docs/guides/api/using-custom-schemas)
for the distinction between schema and object privileges. Do not copy its broad
example grants into this application's role model.

Validated December 8, 2026 against main
`739af91790e0c0d02320ce9cab75a4c614cda36d`.

## Why this check exists

A separate Supabase Preview project exists, but that does not prove a particular
Vercel Preview connects to it or that its schema matches current application code.
Read-only inspection found selected baseline objects missing in the nonproduction
database while later sermon material objects were present. Migration numbers
must not be treated as a contiguous, automatically applied sequence.

`scripts/audit/preview-schema-preflight.sql` checks 28 selected requirements:

- Exact RPC signatures, SECURITY DEFINER/INVOKER mode and execution privileges.
- Schema USAGE for each required caller, separately from object privileges.
  An object grant alone does not prove that the caller can resolve that object.
- Bulletin/seasonal/sermon tables, RLS enabled, expected authenticated SELECT,
  and no direct anonymous or authenticated write grants on these private tables.
- The proposed 071 attendance RPC is a separate `attendance-proposal` scope,
  not a requirement for deploying unchanged main.
- Its invoker dependencies must also have each required table privilege and RLS.
  An executable RPC alone does not prove the caller can use its tables.
- Five authenticated-page dependencies, including the dashboard status board,
  separately check SELECT, enabled RLS,
  a restrictive registration boundary and absence of anonymous data privileges.
  A policy name/mode check is not proof that its expression is correct.
- The existing attendance-toggle RPC must remain invoker-only; its caller needs
  SELECT, INSERT and UPDATE on attendance_records, with RLS and the restrictive
  registration boundary retained and no anonymous data access.
- The account-onboarding scope checks the exact 064 unregistered-account RPC;
  absence must not be mistaken for an empty pending-account list.

### Credential and login continuation

After the user configured branch-specific credentials, Preview deployment
`6bef384` at `newavehub-aw0nf56rw-newave-hub.vercel.app` built successfully.
The service-role JWT project claim matched the isolated test project; the
OpenAI key was stored as a non-readable Secret. Neither proves provider success.
The user added the exact callback URL and completed login.

The real admin dashboard exposed a missing SELECT grant on
`member_status_messages`. The test table was empty, RLS enabled, with the
restrictive registration boundary intact. Test-only remediation granted
authenticated SELECT and revoked obsolete TRUNCATE/REFERENCES/TRIGGER privileges
from anon/authenticated. No policies, row data or Production settings changed.
The dashboard then rendered successfully. The permissions page separately showed
an unavailable unregistered-account list; catalog inspection confirmed its RPC
is absent. No broad 064 migration was applied to silence this warning.

The expanded report initially returned 25/28: the absent account RPC, intentionally
absent attendance write privileges, and obsolete anonymous TRUNCATE on the status
table. After the scoped status-table correction, an independent rerun returned
26/28; only the absent account RPC and attendance write prerequisites remain.
Real all-role aggregate equality and paid AI execution are still unverified.
AI feature flags remain off. Standalone validation: 382 tests and typecheck pass.

### December 9 continuation

Both 064 functions were absent, not only the account-list RPC. After rerunning
the two registration tests (both passed), the unchanged repository migration
`064_request_only_registration.sql` was applied to the test project only as
`restore_request_only_registration_baseline`. Anonymous execution remains denied,
authenticated execution is granted with the existing function-level checks, and
the insert boundary now requires registration. Auth/member counts stayed at one
each and link requests at zero. A simulated authenticated admin lookup returned
zero rows, then the real browser permissions page showed its normal empty state
instead of the load error. No account was automatically approved or linked.

The isolated branch was missing `BULLETIN_AI_MODEL`. It now uses the existing
test model `gpt-5.4`; `BULLETIN_AI_ENABLED` is temporarily true for the previously
approved one-generation, maximum-$1 synthetic test. Prayer generation stays off.
Preview `dpl_GZcN5MaqtoEAKmHU1eUR1MLLRYYx` (unchanged app SHA `6bef384`)
is READY. Its stable branch alias is
`newavehub-git-codex-atomic-attendance-provisioning-newave-hub.vercel.app`.
The user was asked to add that exact callback and authenticate once, avoiding a
new callback configuration after each rebuild. No AI request has been submitted
yet; configured credentials and a successful build are not provider verification.

Attendance write privileges remain deliberately absent. Catalog inspection showed
that existing test attendance policies differ from current role/scope expectations;
do not blindly grant writes or silently apply the unpublished authorization change.
Production, real roster data, and all Production environment settings are unchanged.

The script starts a READ ONLY transaction, uses a five-second statement timeout,
reads catalogs only, never executes an application RPC, and rolls back. It returns
object names and booleans, not member rows, manuscript content, keys, function
bodies or policy definitions.

## Initial nonproduction result

| Requirement | Result |
| --- | --- |
| Selected 065 bulletin objects | Present; selected metadata checks pass |
| 066 seasonal table/read/write functions | Missing |
| 067 bulletin deletion function | Missing |
| Selected 068 sermon/generation objects | Present; selected metadata checks pass |
| Proposed 071 attendance function | Missing, expected before proposal deployment |

This initial inspection was evidence about the test project, not Production. No hosted
SQL migration, configuration change, data reset, AI request or sheet write was
performed. Both bulletin Storage buckets were separately confirmed private with
3 MB limits; bucket checks are not part of this catalog script.

## Approved test-only continuation

The missing 066/067 and proposed 071 were subsequently applied to the test
project. Existing data was not reset. All original 15 catalog checks then passed.
An actual rolled-back RPC probe exposed missing underlying table privileges;
the report now checks five dependencies too. The initial expanded result was
17/20, with three attendance dependencies needing test-environment remediation.
After explicit approval, only SELECT/INSERT on attendance_events for authenticated
and service_role, and INSERT on audit_logs for service_role were granted in the
test project. Existing RLS was preserved. The expanded report now passes 20/20.

A separate transaction temporarily supplied the missing service privileges,
created two synthetic events, repeated the request without duplicates, and
verified two matching audit records. ROLLBACK removed both the test records and
temporary grants; a follow-up read confirmed zero residual synthetic rows.
This verifies database behavior under the required grants, not browser/Auth E2E.
After the approved grants, the same probe passed without temporary grants.
Anonymous and unlinked authenticated RPC calls were rejected. A final read again
confirmed zero residual synthetic event/audit rows.

The attendance validation branch received branch-only Preview overrides pointing
to the test database. AI flags are false and external write credentials are empty.
The service-role value could not be verified as a usable credential through the
connected tool, so it is empty too; service-backed application tests remain blocked.
The exact reviewed attendance commit was rebuilt as a READY Preview. After
explicit authorization for temporary Preview access, the public bulletin returned
HTTP 200. An isolated Playwright Chrome profile inspected six routes at 390px and
1440px (12 screenshots): home, bulletin, prayer, links, attendance and sermons.
All final responses were 200 with no horizontal overflow, page errors or visible
data-connection error. Attendance showed the login screen; sermons redirected to
the home login screen. The test bulletin correctly showed an empty public state.
The browser blocked non-GET/HEAD/OPTIONS requests and did not use a personal
Chrome profile. The temporary access handoff file was deleted before browsing.
Screenshot inspection does not establish authenticated actions or real mobile
post-login behavior; those remain pending a test login and service configuration.
Production, existing test accounts and operational Sheets were unchanged.

## Authenticated Preview continuation

The user resumed login validation. The exact callback for the isolated attendance
Preview was added to the test project's redirect allowlist without changing Site
URL or existing redirects. An expired OAuth request was restarted; the fresh
login returned to the correct deployment. Missing page-read prerequisites were
repaired only in the test database, preserving RLS and registration policies.
No anonymous read or authenticated data-write permission was added by that repair.
Unused table-administration privileges were also removed from the four checked
test tables. The expanded catalog report passes 24/24 after remediation.

On the actual authenticated admin page, attendance loaded and selecting the
existing date rendered the empty test roster correctly. A dedicated synthetic
future date then created the two standard events through the browser/server
action/RPC path. A repeat request displayed the already-exists result; a separate
DB query confirmed exactly two events and one creation audit per event, with no
attendance records. Those exact synthetic event and audit IDs were removed,
and a follow-up read confirmed zero residual rows. Existing dates were untouched.

This closes admin login, page-read, event-create, audit and retry validation for
that attendance deployment. Other roles, service-backed aggregate counts, paid
AI and real mobile behavior are not established. The service credential remains unset.
Authenticated dark-mode screenshots at requested viewport widths 390 and 1440
were inspected with no horizontal overflow (content widths 375 and 1425 after
scrollbars). The viewport meta tag remains device-width/initial-scale=1. This
desktop Chrome viewport check does not replace a physical mobile-device test.

### Member-toggle follow-up

Two synthetic active/care members and two dedicated future-date events were
seeded only in the test project. The first actual UI toggle failed because the
invoker lacked attendance_records INSERT/UPDATE. Optimistic state rolled back,
controls unlocked and an independent database read found zero persisted records.
With those two privileges temporarily supplied, a single worship toggle for A
and the paired worship/group toggle for B succeeded. Other-member controls stayed
available while one member was pending. Three present records and exactly one
audit per record were independently verified. Reload preserved the displayed
state. Reversing both actions produced three absent records and exactly two
audits per record; another reload preserved the absent state.

The temporary grants were revoked, preserving SELECT and existing RLS. Exact
synthetic member/event/record/audit cleanup committed successfully. The immediate
residual-row verification hit a connector internal error; a subsequent read-only
retry independently confirmed all four residual counts were zero and both temporary
write grants were absent. The expanded catalog report returns **25/26**, correctly
marking the restored missing write prerequisite as not ready. Do not silently
grant broad permissions just to make the report green; permanent provisioning
must be reviewed with the actual role policies. These checks establish this admin
write path only, not cross-browser concurrency, other-role UI or hosted latency.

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
  RLS disabled, excess grants, wrong execution mode, missing service execution
  grants, and each invoker table privilege separately (SELECT does not imply INSERT).
- Applying actual 066/067 after actual 068 in an isolated synthetic fixture
  preserves existing bulletin snapshots, sermon data/revisions and generation
  results byte-for-byte at the JSON value level.
- The authenticated-page follow-up passed 380 tests, typecheck, changed-file lint
  using the existing explicit ESLint config, and a Next 16.2.6 production build. Its six focused
  tests include missing SELECT, disabled RLS, anonymous grants and missing or
  permissive registration boundaries.
- No application runtime, authorization rule or migration is changed by this PR.
- The toggle-prerequisite follow-up passes 381 tests (seven focused catalog
  scenarios), typecheck and changed-test lint. It changes only the read-only
  report, its tests and this evidence; no runtime code is modified.

References: PostgreSQL [catalog lookup and privilege inquiry functions](https://www.postgresql.org/docs/17/functions-info.html)
and [read-only transactions](https://www.postgresql.org/docs/17/sql-set-transaction.html).

## December 10 refresh

Merged main `d4f3773`. Fresh typecheck, all 391 tests (none skipped), targeted
lint and production build pass. Catalog tests continue to distinguish missing
objects, overloads, role grants, RLS, security mode and invoker prerequisites.
The report remains a read-only transaction and does not run application RPCs.
No hosted catalog read or grant repair was repeated during this refresh, and
historical hosted findings are not represented as a new passing target check.
