# Request-local current member reads

Validated December 8, 2026, against main `739af91790e0c0d02320ce9cab75a4c614cda36d`.

## Scope

Navigation and page content previously selected the same authenticated member
independently. They now share a server-only React render cache keyed by both the
Supabase client instance and authenticated user ID. The projection is the union
of fields already needed by these readers: `id, group_id, role, status`.
These additional fields are not passed to the navigation client component.
The sermon page permission read also uses the same render snapshot. Sermon
actions, including the separately authorized list action, retain their existing
fresh membership read. No displayed text or action permission changes.
The links page also shares request-local authentication and member reads with
navigation. Its client receives only `{ role }`, not member ID, name or email.
Its public RPC, registered-member guard and fresh mutation checks are unchanged.

Only render consumers opt in. `getOrCreateCurrentMember` defaults to a fresh
database read, including when invoked by a mutation during a render. Its deleted
account check still precedes member access and is not cached. Existing RLS,
registration checks, role checks, public-history restrictions, and auditing are
unchanged. No database migration or environment variable is required.

This is not a process-global or cross-user cache. React invalidates its render
cache between requests; it uses object identity for object arguments. A new client
instance therefore deliberately does not reuse another client's result. See
[React cache semantics](https://react.dev/reference/react/cache).

## Reproducible evidence

Run with the project's Node runtime:

```sh
node --conditions=react-server scripts/audit/verify-request-member-cache.mjs
npm run typecheck
npm test
npm run build
```

The probe uses the actual React Server Component renderer bundled by Next and
the actual Supabase SDK, with an in-memory synthetic fetch implementation. It
never contacts a database or external service and contains no credentials.

- Two uncached member reads become one query within a single render.
- Seven roles across four registration states retain the same behavior.
- The actual sermon server page function runs with the real RSC cache and SDK
  fixture across 28 role/state cases plus anonymous access. Navigation/page reads
  deduplicate and unauthorized viewers redirect before calling the list action.
- The actual links server page uses the real request-auth and member render
  caches across 28 role/state cases. Each render performs one auth read and one
  member read shared with navigation. Anonymous users perform no member query.
  Missing members, invalid roles and member-query errors remain read-only;
  public-query errors render a generic error without backend details.
- Ten concurrent render requests produce ten member queries, not one shared query.
- Distinct clients and distinct user IDs remain isolated within a render.
- A role/status change is visible on the next request.
- Default mutation authorization reads ignore an existing render snapshot.
- Deleted accounts, unlinked accounts, and recovery after a query error retain
  their existing handling. A cached error does not survive the next request.
- All 376 tests, typecheck and production build pass. Changed page/probe/tests
  pass lint. The dashboard prop-only change adds no lint diagnostics; its seven
  existing errors and thirteen warnings match the pre-change file exactly.

This proves query-count reduction, not production latency or p95 improvement.
No production request, database write, setting change, or deployment was made.
Hosted authenticated verification requires an explicitly isolated Preview: a
Preview deployment alone does not establish that its database is nonproduction.

An earlier links trial was deferred because of existing dashboard hook lint
errors. The follow-up limits the dashboard edit to one prop type annotation and
compares its full lint output against the unmodified file. No unrelated state
flows are changed, and this is not a claim that whole-app lint is clean or that
every member read in the application has been eliminated.

## December 10 refresh

Merged main `d4f3773` into this feature branch without dropping the recent editor
or mobile-modal fixes. Typecheck, **385 tests** (none skipped), the real RSC/SDK
probe, and the production build passed again. The probe still reports two member
reads becoming one, 28 role/state cases each for member/sermon/links behavior,
ten isolated concurrent renders, and fresh mutation authorization.

Twelve changed code files pass lint with zero diagnostics. The one-line dashboard
prop-type edit has the same seven errors and 14 warnings as current main, verified
by comparing rule IDs, severities and messages against the unmodified file. This
is a **remaining gate**, not a lint pass: the changed-file CI proposed in #264
would reject that file until the independently reviewed dashboard cleanup is
included. Keep this PR in Draft rather than suppressing those checks.

Local integration with #263 passed **396 tests** and typecheck. Its bulletin
conflict must retain both `Promise.all` and `getRenderMemberRow`; the prayer page
and test helper merged cleanly. No cross-request cache, service-role workaround,
SQL, environment change, hosted write or Production deployment was introduced.
