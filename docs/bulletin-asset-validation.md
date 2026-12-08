# Bulletin image access and caching verification

December 8, 2026. Main baseline: `739af91790e0c0d02320ce9cab75a4c614cda36d`.
No Production changes or hosted database/configuration writes were made. Git
integration builds the feature branch as a Preview; that is not live data validation.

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

- 378 tests pass; typecheck, changed-file lint and production build pass.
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
