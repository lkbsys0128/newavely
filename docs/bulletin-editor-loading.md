# Bulletin editor loading

## Finding and change

The bulletin reader and editor previously shared one client module. Reading a
bulletin therefore also loaded editor-only code for sorting, announcement import,
English editing and sermon selection. The editor is now a separate module loaded
by `next/dynamic` only when the existing authorized create/edit state is active.
The reader imports no editor modules. The existing editor and reader function
bodies were moved without changes; the editor still imports the reader for preview.

Loading feedback uses the shared Korean/English language provider. This code split
is not an authorization boundary: the existing server action/RPC permission checks,
draft/public separation and versioned save path remain unchanged.

Image upload preview state is now updated with the selected file in the event
handler, instead of scheduling another parent render from an effect. The effect
only releases the previous object URL on replacement, clearing or unmount.

## Measured bundle result

Baseline app code: `739af91790e0c0d02320ce9cab75a4c614cda36d`; the local baseline
worktree also contained validation-only CI files with no application code changes.
Both local production builds used Next.js 16.2.6 and Node 24.23.0, no Supabase
credentials, and Chrome in a fresh temporary profile. Browser request routing
disabled cache and blocked non-local requests. Actual requested `/bulletin`
JavaScript response bodies were collected:

| Initial JS | Before | After | Reduction |
|---|---:|---:|---:|
| Uncompressed bytes | 1,373,231 | 1,294,175 | 79,056 |
| Sum of per-file gzip bytes | 376,056 | 351,893 | 24,163 |
| JS requests | 13 | 13 | 0 |

Gzip sizes are computed with Node zlib, not measured wire-transfer bytes. This is
one deterministic bundle comparison, not a latency percentile or production
LCP/INP improvement claim. The initial route was the credential-free error state,
which loads the same client entry; live published content was not fetched.
The editor's distinctive code marker was present before, absent after initial
load, and present after clicking edit in the development UI fixture.

## Verification

- Typecheck and all 377 test-runner cases passed on this independent main branch.
- Changed-file lint: no errors; three pre-existing image-element warnings remain.
- Local production build passed.
- Browser checks cover 320px, 390px and 1440px, both languages, light/dark (12 combinations), input retention
  through preview, editor close, absence of horizontal overflow and no page errors.
- Image selection/replacement, invalid-file clearing and cancellation were checked;
  all three generated object URLs were revoked.
- Reader and editor function bodies match the baseline exactly after extraction.

Reproduce with local baseline/candidate production servers and a separate candidate
dev server for the existing development-only fixture:

```sh
BASELINE_URL=http://127.0.0.1:3170 \
CANDIDATE_URL=http://127.0.0.1:3171 \
UI_URL=http://127.0.0.1:3172 \
PLAYWRIGHT_MODULE=/path/to/playwright \
BROWSER_EXECUTABLE=/path/to/chrome \
node scripts/audit/verify-bulletin-editor-loading.mjs
```

Playwright is verification tooling, not a new application dependency. The script
rejects non-localhost URLs. Screenshots and detailed request sizes are written under
`output/bulletin-editor-loading/` and are not committed. No credentials or member
records are needed. Sanitized request sizes and results are committed in
`performance/2026-12-08-bulletin-editor-loading.json`. The fixture cannot be opened in a production build; that
restriction was preserved. It reports an expected sermon-source setup error without
database configuration. Saving/publishing, external AI and live DB writes were not
exercised in the browser and are not claimed as verified here.

## Rollout

Draft PR only; Production requires separate approval. No SQL, environment changes
or data migration. After approval, verify an admin's real editor and the anonymous
reader on Preview, including slow chunk delivery and a live draft save, before
release. Editor users incur an extra on-demand chunk request; readers avoid that
code altogether. Existing calendar initialization and unrelated hook/lint findings
remain separate work. Roll back by reverting the code-only change.

## December 10 refresh

Integrated main `d4f3773` at `5c11335`. Merge conflicts were resolved by moving
the latest main editor body into the deferred module, including the current
minimal UI, shared section navigation and notices. Direct source comparisons
confirm both the reader and editor function bodies match current main exactly.
Tests referencing the moved editor now read its new module.

Fresh checks: typecheck, all 386 tests (none skipped), production build, and
changed-code lint pass (zero errors, three pre-existing image warnings).
Both builds use the same locked dependencies, without database credentials.

| Initial JS | Current main | Refreshed candidate | Reduction |
|---|---:|---:|---:|
| Uncompressed bytes | 1,377,421 | 1,297,011 | 80,410 |
| Sum of per-file gzip bytes | 377,336 | 352,769 | 24,567 |
| JS requests | 13 | 13 | 0 |

The same localhost-only production-build browser measurement was rerun. The
earlier table is historical. This remains a credential-free error-state route
measurement, not live content, wire compression, LCP, INP or hosted latency.

All 12 UI combinations (320/390/1440px, Korean/English preference, light/dark)
pass. The probe now checks actual locale/theme, holds the editor chunk to verify
localized loading feedback, preserves input through preview, closes the editor,
and checks image replacement/invalid input/cancellation and object URL cleanup.
External requests and all non-GET/HEAD requests are blocked. Existing untranslated
editor labels and the fixture's unavailable sermon-source message remain.

No database, environment or production changes. Real authorized draft saving
and published reader validation remain release gates; do not treat this local
synthetic exercise as a live save/publish verification.
