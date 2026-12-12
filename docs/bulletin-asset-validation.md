# Bulletin image access and caching verification

December 8, 2026. Main baseline: `739af91790e0c0d02320ce9cab75a4c614cda36d`.
No Production changes were made. Git integration builds the feature branch as a
Preview; that alone is not live data validation. Subsequent isolated test-project
checks are recorded separately below.

## Change

`/api/bulletin-image` already signs private web bulletin assets with the current
user's Supabase client and a 60-second TTL. Successful redirects already use
`Cache-Control: private, no-store`. Apply the same directive to its empty 404
responses so a denied or missing image is explicitly not cached across publication
or authorization changes. This is a defensive HTTP contract, not evidence that a
particular browser or CDN was previously caching these responses.

The route still rejects malformed paths before creating a client. It does not
use service-role, public bucket URLs, a shared cache, or a fallback read. There
are no database policy changes or new dependencies.

## Verification

- Initial 378 tests, typecheck, changed-file lint and production build passed.
  The hosted-probe follow-up passes 379 tests, typecheck and changed-file lint.
- Route tests run actual handler code with the actual Supabase SDK and synthetic
  fetch. Verify invalid paths, fixed bucket, fresh signing on every request,
  60-second expiry, empty denials, denied/allowed/denied transitions, and no-store.
- Local Next production-mode HTTP: malformed asset request returns 404 with
  `Cache-Control: private, no-store` and no redirect.
- SQL fixture uses actual migrations 050/051/065/067 and Storage policies with
  RLS enabled. Seven roles across active/care/new/inactive, anonymous access,
  missing identity, hidden content, future drafts, unreferenced files and an
  unrelated bucket are checked.
- Saving a draft preserves public access to the previous publication. Publishing
  changes it. Deleting the latest bulletin falls back to the prior publication,
  not a newer draft. Deleting all bulletins removes public asset access.
- The same fixture passes PGlite and real PostgreSQL 17.6 through psql in a
  disposable, network-disabled container with no host ports. All objects roll
  back; the container was removed.

```sh
node --test test/bulletin-image-route.test.mjs test/bulletin-asset-sql.test.mjs
# Only in an EMPTY disposable PostgreSQL instance:
psql -X -v ON_ERROR_STOP=1 -f test/sql/web-bulletin-assets.sql
```

## Boundaries of this evidence

PostgreSQL fixtures exercise Storage metadata policies, not the hosted Storage
service or object bytes. Synthetic SDK tests assert the requested expiry; they
do not prove a live signed URL expires at the provider. Supabase documents
[expiry in seconds](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl)
and [Storage RLS access control](https://supabase.com/docs/guides/storage/security/access-control).

Already issued signed URLs must be treated as bearer access until their expiry;
changing a publication or role is not a guarantee of immediate URL revocation.
The existing legacy whole-image bulletin path uses a 3,600-second URL, while web
bulletin assets use 60 seconds. Neither TTL was changed here. No policy can erase
image bytes a viewer has already received. Hosted expiry/revocation and object
recovery remain explicit nonproduction validation gates.

## Hosted test-project follow-up

The isolated attendance Preview (`6bef384`) was used with the test Supabase
project, AI disabled and no external write credentials. This was not deployment
of this PR's HTTP cache-header change. A real administrator browser session saved
one synthetic web bulletin draft. An independent anonymous RPC returned null,
confirming the draft was not public. `get_public_bulletin()` returns scalar JSON,
so counting SQL result rows is not a valid publication check.

Image upload was blocked by the Chrome extension's file URL permission; no
Storage object was created. Publication confirmation then hit a browser-control
timeout, and DB version remained 1/unpublished. Full browser publication and
Storage expiry remain unverified, not application failures inferred from a tool
timeout. The exact synthetic draft and its creation audit were removed after
the check; independent reads confirmed zero fixture rows/audits, zero bulletin
asset objects, and a null public result.

`scripts/audit/verify-hosted-bulletin-rollback.sql` subsequently passed **28/28**
role/state cases on the isolated hosted database. It uses synthetic identities
and simulated request claims, not Auth tokens. Four active/care owner/admin
cases could save; 24 other cases were rejected without audit/data changes.
Accepted cases checked draft privacy, hidden-section exclusion, publication,
unpublished edits, stale-save/delete rejection, deletion fallback and exactly
four audit records. All writes and identities rolled back, and independent
queries found no synthetic Auth/member/bulletin/audit rows. It does not grant
privileges, alter policies, call external providers or modify existing bulletins.

```sh
node --test test/hosted-bulletin-probe.test.mjs
# Only against an explicitly verified isolated test project:
psql -X -v ON_ERROR_STOP=1 -f scripts/audit/verify-hosted-bulletin-rollback.sql
```

The probe has an unused-future-date guard and short statement/lock timeouts.
Its local regression also checks rollback cleanup. It is an operational test
script, not a migration and must not be applied to Production.

## December 10 refresh

Merged main `d4f3773`. Fresh typecheck, all 388 tests, targeted lint and production
build pass. Actual handler/SDK tests and disposable PGlite Storage-policy fixtures
recheck malformed paths, no-store denials, TTL requests, draft/hidden/latest access,
role/state cases and rollback cleanup. Historical hosted results above were not
rerun in this refresh. Real object upload, hosted URL expiry and full browser
publication remain unverified; no production/Storage/permission change was made.

## December 11 merge verification

Integrated main `7065d5d` without conflicts. Node 24.22.3 clean locked install,
typecheck, all 443 tests (no skips), changed-file lint (four files, no warnings),
and production build passed. The actual production-mode local HTTP endpoint
returned an empty 404 with `Cache-Control: private, no-store` and no redirect
when the asset path was absent. The temporary server was stopped afterward.

The current handler/SDK and disposable PGlite tests rechecked Storage visibility,
draft/publication isolation, 28 role/state cases, audit and rollback cleanup.
No hosted SQL, real image upload/download, publication, credential or environment
change was performed. Hosted signed-URL expiry remains outside this validation.
