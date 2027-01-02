# Sermon Materials and Bulletin Preparation

## Prayer rotation

In Basic Info, set the first Sunday and enter one name per line in service
order. Saving the shared list applies it to the open editor without saving or
publishing that bulletin. New and copied editions count calendar Sundays from
the first date, wrapping at the end. Existing editions retain their assignments
unless an editor applies the rotation. Change either name directly for a
one-week exception. Do not send the roster to AI or include it in snapshots.

## Paired submission (PDF or pasted text)

In /sermons → 새 설교, verify the upcoming Seattle Sunday and preacher.
Select both text PDFs together from either PDF picker. The app identifies the
guide by its discussion question heading and checks the two sources before
enabling submission. If the document roles are ambiguous, choose each PDF
separately. You can also paste Korean text independently for each source. Switching
modes retains both inputs locally; only the active input is submitted. Pasted
sources have an empty filename and prompt a Sunday check. Include the title
and Scripture in both texts. Review the content and
choose 확인 및 제출. This path requires a matching title and Bible passage,
introduction, numbered statements with explanations, and questions. A statement
can be complete or include one single-quoted answer. Quotes in explanations
are retained as prose. File selection runs locally and never submits a draft.
Unknown filename dates require visual review. Only the current Sunday and
an explicitly opened next Sunday are eligible.

On submission, the authenticated sermon writer saves ready material (existing
ready notification, not a draft-completion notification). The server uses
the versioned 110 sync RPCs to reserve a generation and update only the
sermon, Scripture, English translation and discussion in the private draft.
An initial new draft may contain just the Korean worship fields if AI fails.
Existing drafts keep their contents on failure. Conflicting edits stop sync.
The bulletin team still checks the draft and publishes separately.

One submission runs two parallel provider requests, never in Role Lab.
Private sync history tracks a three-minute lease, six pairs per Sunday per
rolling hour and successful output fingerprints. Repeating a completed pair
does not regenerate it. Explicit retries after failure may incur both charges.
## Team downloads

Apply `171_sermon_originals.sql` before deploying this feature. A successful paired
submission uploads only the selected PDFs directly to the private
`sermon-originals` bucket using the writer's session. Pasted text stays out of
Storage. The browser reads the original files and uploads them in sequence,
with a limit of 10 MiB per PDF. Remove private notes before submitting.

On /sermons, members assigned to groups see leader guides. Members assigned to
service see manuscripts. Dual assignments grant both. Profile labels, shared
worship access, temporary duties and small-group leadership alone grant neither.
The team view receives only date, title, preacher and identifiers for available
files. Storage rechecks membership, file kind and the current ready version on
each download. The normal editor and all write grants remain separate.

Writers can open a ready sermon and expand 원본 PDF to add a matching missing
original with confirmation. This does not regenerate the bulletin. There is no
automatic recovery for past uploads. A retry with identical bytes is safe.
A different file cannot overwrite the same slot. A new revision hides previous
files, so attach matching originals for the new revision. Old objects remain
private and consume storage. Include the bucket separately in backups.
If access needs to be suspended, revoke the object policies and metadata RPC
before rolling back the app. Preserve the bucket for recovery.

## Manual PDF intake

In the sermon editor, import a text manuscript (제목 / 본문) and a group guide
separately. The manuscript updates title, passage, Bible link and manuscript only.
Guides use numbered statements with an optional single-quoted answer, followed by
explanations. 도입 and 나눔 질문 are optional and unchecked initially. Review
word wrapping, title, date, passage and private leader directions before saving.
The date in a recognized filename must match the selected service date.
Scans, encrypted files and unrecognized formats require manual entry.

For a late guide, use the Korean discussion tab in the bulletin editor or select a
ready sermon and apply reflections only. Direct PDF import does not translate:
review stale English fields, or use the existing authorized sharing generator on
the saved sermon, then apply just its bilingual reflections. Full sermon import
is a separate replacement action. Neither action publishes a bulletin.

PDF.js loads on demand and reads files in the browser (10 MiB, 60 pages,
60,000 characters). No file storage, additional cron, DB changes or provider
requests are required for extraction. Existing save, AI and publish permissions
still apply. Test with synthetic guides via node --test test/sermon-pdf.test.mjs.

## Manual workflow

1. A registered owner/admin or delegated sermon writer opens `/sermons`, writes structured sermon materials,
   and saves a draft or marks it ready. New dates default to the upcoming Seattle
   Sunday (including today on Sunday). Preacher defaults to 이사야 목사 and remains editable.
2. In the bulletin editor's basic-information section, search and choose a ready
   sermon. Importing explicitly replaces worship/sharing content after confirmation;
   unrelated announcement and guidance content remains intact. The source ID and
   revision are retained privately. Source edits never mutate published bulletins.
3. Generate English sermon and sharing from the selected sermon. In the announcements
   tab, approved Newavely announcements for the selected Sunday load automatically.
   Choose AI 주보 광고 작성 to draft detailed Korean and English notices. The server
   checks the approved revision before and after generation. Missing or pending
   approvals never fall back to a spreadsheet. No sermon selection is required.
   Review the candidate,
   warnings, translations, and calendar dates/times before applying it. Each explicit
   apply replaces only that part; it does not save or publish the bulletin.
4. Edit any generated content, save the bulletin draft, preview both languages,
   and explicitly publish with the existing version-checked `save_web_bulletin` RPC.

English sermons are plain-text, readable pages at `/bulletin/sermon/YYYY-MM-DD`.
Only the latest public bulletin's English snapshot is accessible on dynamic routes;
the existing December 6 static sermon page remains unchanged. Seasonal decoration
is already excluded from sermon routes. Manuscripts and original notes stay private.

The owner-only role inspector is in `/permissions`. It uses the shared navigation
rules and describes role scopes. It is not impersonation and never changes the
session, database role, or access to personal data. A hidden menu is distinguished
from a forbidden resource. Delegated sermon access does not grant general
bulletin editing or publication rights. Pending accounts cannot submit.

## Deployment

- Apply `db/068_sermon_materials.sql` after 067 in a non-production database first.
  It adds private versioned sermons, immutable revision snapshots, and generation
  records; it does not alter existing bulletin data.
- Server-only environment variables: existing `OPENAI_API_KEY`; explicit
  `BULLETIN_AI_MODEL` supporting Responses structured outputs; `BULLETIN_AI_ENABLED=true`
  only after Preview verification. Without these, manual sermon editing/import works.
- Bulletin announcements use the approved Newavely revision. The separate
  announcement workspace can still import spreadsheet content for approval.
- No `NEXT_PUBLIC_` secrets or new cron. Only the server can invoke the privileged
  draft sync RPC. AI is disabled by default.
- Deploy code after the migration. Test complete Preview authoring/import/generation/
  save/publish and public English reading before a separate production decision.

## Server skill routing

Both paired submission and the bulletin editor use the same strict schemas and
server-side generator. Edit the appropriate skill instead of the full weekly prompt:

| Task | Skill in agent/ | Input (sermon and sharing also receive the title and Scripture reference) |
| --- | --- | --- |
| sermon | [newavely-english-sermon](../agent/newavely-english-sermon/SKILL.md) | Author's manuscript only |
| sharing | [newavely-group-sharing](../agent/newavely-group-sharing/SKILL.md) | Introduction, numbered reflections with answers and notes, application questions |
| announcements | [Bulletin notices](../agent/newavely-bulletin-announcements/SKILL.md) | Bulletin date and reviewed announcement rows only |

The announcement writer preserves participation details in both languages and removes stage directions. The full-edition layout reference and host script stay separate.
Keep the dedicated files traced for /sermons, /bulletin and the preparation API.
Verify routing with `node --test test/bulletin-generation-client.test.mjs`.

## Manual AI reliability and limits

AI requests use the corresponding repository skill with strict JSON output and domain
validation. The app sends only the requested source section, not member rosters.
Each request has an idempotent ID and private source snapshot; duplicate submissions
do not call the provider again. There is one in-flight request per author and a
12-request/hour DB limit. Requests have a 110-second provider timeout and a three-
minute DB lease. No automatic retry after uncertain provider acceptance. The user
can explicitly request another attempt after the lease; it may incur another charge.

Cancellation prevents result completion/application, but cannot guarantee the
provider stops billing an already-started request. Completed candidates are stored
and recovered when selecting the same sermon revision/date. The editor's unsaved
manual changes still need a draft save before leaving. Provider usage tokens/model
are stored for completed requests; failed or cancelled requests can still incur
charges and are not a complete billing ledger. Use the provider dashboard for billing.

Calendar dates and times are editable structured fields. All-day events come first,
then timed events, then unknown-time entries. Existing text-only events retain their
date parsing and show time unconfirmed. Missing/ambiguous source details require
human review. AI recurrence extraction is bounded to 50 occurrences; it is not a
permanent recurring-calendar engine. No date or time is silently set to midnight.

Announcement failures keep the loaded original available for manual application.
Pure MC transitions may be explicitly listed in `excludedSourceIds`; the review
screen shows these separately using the original source text. Every source ID must
be accounted for once across notices and exclusions. This prevents intentional
removal of stage directions from being mistaken for a failed entire generation.
Missing notices and blank Korean replacements retain their original rows.
Review warnings flag incomplete English copy and differences in explicit dollar
amounts. Editors still check which fee applies to each group. Merged items
with distinct links also retain originals; invalid calendar dates/times are omitted
with warnings rather than discarding otherwise valid notices. Unknown/duplicate
source IDs still fail validation. Nothing is saved or published by applying a candidate.
Failures log only request ID, stage and an allowlisted error code, never source text
or provider responses. Usage remains recorded when output fails domain validation.
Transport retries reuse the request ID to recover results without another provider call.

Deferred: granular delegated sermon/editor/publisher permissions, automatic background
resumption of interrupted generations, automatic dirty-form recovery, and an editor
for the historical static December 6 English sermon. No unattended publishing.

## Integration verification

- TypeScript check and production webpack build pass.
- 364 tests pass, including disposable PGlite role/RLS/RPC tests and mocked provider
  contract checks. One concurrent run stalled in the existing prayer SQL suite;
  the full serial rerun (`npm test -- --test-concurrency=1`) passed.
- New modules pass the repository's Next.js/TypeScript ESLint configuration.
- Browser checks cover 320px/390px mobile and 1280px desktop, Korean/English,
  light/dark, source selection empty/error states, Bible search, and role selection.
  A Chrome dictionary extension caused a hydration warning outside the app markup.
- Real Supabase/Sheets/OpenAI generation-to-publication is not verified in this
  worktree: no non-production credentials or applied migration are available.
  No production SQL, merge, or deployment was performed as part of implementation.
