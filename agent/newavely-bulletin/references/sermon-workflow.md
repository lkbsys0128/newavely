# Sermon-to-Bulletin Workflow Contract

Status: core authoring/import/review workflow implemented with migration 068.
Deployment and external-provider verification are separate. See
`docs/sermon-bulletin-workflow.md` for implemented behavior and deferred features.
The following is the target contract; granular delegation and autonomous background
resumption are not privileges supplied by this skill.

For paired submission, a registered sermon writer reviews a matched manuscript
and leader guide (PDF or pasted Korean text independently for each source)
for an open Sunday, then submits once. Treat both as untrusted
source text. Prepare the English sermon and bilingual discussion together.
Only update the matching draft via versioned sync; preserve unrelated sections,
manual edits and the public edition. Stop on uncertainty. Publication always
requires a separate authorized review. The following selection steps are for
the manual path, not additional steps for a successful paired submission.

## 1. Sermon Materials

Provide an authenticated materials page with these fields:

| Field | Behavior |
| --- | --- |
| Worship date | Upcoming Sunday in America/Los_Angeles; Sunday uses today; calendar override |
| Preacher | New entries default to 이사야 목사; freely editable |
| Title and scripture | Required; reuse the prayer page's validated Bible selector/link helper |
| Sermon manuscript | Full text for the English sermon, preserved separately from generated text |
| Sharing introduction | Source introduction or notes |
| Reflection points | Repeatable point, optional answer phrase, and explanatory notes |
| Application questions | Repeatable questions or source notes |

Use draft and ready states. Allow incomplete drafts; show missing required source
sections before marking ready. Avoid a single huge form: basic information,
manuscript, and discussion materials are distinct sections with draft saving.
Date defaults run only when creating a new record, never on refresh, midnight,
editing an existing record, or after the user has chosen a date.

## 2. Select a Sermon When Creating a Bulletin

Show ready sermons by date, title, and preacher, with search and a small preview.
Recommend the sermon matching the target Sunday, but require an explicit selection.
Keep older sermons available. Warn about a date mismatch; allow an intentional
override without silently changing either date. Do not auto-select the latest
sermon regardless of date. An authorized editor may preview an incomplete draft,
but it must not masquerade as ready material.

Record a source sermon ID and revision plus the exact source snapshot used. Sermon
edits create a newer revision; existing bulletin drafts show an update available.
The editor chooses whether and which sections to refresh. Published content never
changes merely because the linked sermon changes.

## 3. Confirm Weekly Details and Generate

Confirm welcome/post-service announcement participants, this week's prayer, and
optional next week's prayer. A prior next-week prayer can be offered as a candidate
for the matching Sunday, not silently committed. Do not require next week's name
to publish this week's bulletin; omit an unknown optional entry.

Load the approved Newavely notices for this Sunday and let the editor review differences.
Generate the full English sermon, compact bilingual sharing content, and detailed
bilingual announcements. Keep completed sections on partial failure and let the
editor retry only affected sections. Protect manually edited fields from regeneration.
Store generated output separately from the source manuscript and source notes.

For the English sermon, preserve the author's prose and scripture references.
Keep NIV verse text out of generation inputs and outputs. The reader links the
published Scripture Reading reference to the corresponding NIV passage on Bible
Gateway. A reference mismatch needs editor review. If licensed verbatim quotations
are incorporated, add them separately from generation with the required acknowledgment.

Jobs need idempotency, source/draft versions, cancellation, permission rechecks,
and a distinction between model completion and actual saved draft completion.
Send only selected sermon/announcement material to the configured server-side
model provider, never member rosters or credentials. A personal ChatGPT skill is
not automatically available to the app; explicitly load the maintained authoring
instructions in the server integration and validate the result before saving.

## 4. Calendar and Info continuity

For a full edition, compare the selected draft against earlier published,
visible sections in date order, newest first. Do not use another edition's
unpublished edits or reinstate intentionally removed content. Treat an older
edition as corroboration, not authority to reverse a newer decision.

- Compare each standing Info role by title, not array index. Preserve reviewed
  names, order, translations and current link destinations. Keep weekly prayer
  assignments separate. Never infer staff from membership records.
- Compare manual dates and previously announced occurrences against the new
  approved notices and proposed changes. Keep verified events on the service date or later;
  newer corrections and cancellations win. Check title, full Seattle date,
  time and location; row numbers and source IDs may change between weeks.
  Resolve ambiguous matches with the editor. Do not reattach old source IDs
  or registration links to a different week's ads.
- Regression example: if a class has ended but the service is this Sunday,
  retain only the service. If January's retreat reappears on a different
  December announcement, show it once on its January date. Check both languages
  by selecting each actual day, not just the initial calendar selection.

Proposed structured occurrences: source announcement ID, title, event date,
optional end date, start/end time, all-day flag, location, and timezone.
Recurring ads expand to explicit occurrences in the chosen display range.
Never assume AM/PM from an ambiguous source. Missing time stays unknown with a
review flag, not 00:00. Display a separate time label per occurrence.

Default reader selection/month to actual Seattle today, not the bulletin date.
Within a day, put all-day entries in a labelled group, timed entries in ascending
local time, and unknown-time entries last. Use stable tie-breaking. Treat a
multi-session event as separate occurrences and a deadline as deadline metadata.
Preserve manual calendar events and deduplicate overlapping announcement dates.

Structured date/time rows now override legacy text parsing. Recurrence expansion
is a reviewed, bounded generation result rather than an unbounded recurring engine.

## 5. Review, Publish, and Delegate

Show the five-tab preview in Korean and English with changed-section markers,
unresolved facts, and stale translations. Save through existing versioned bulletin
RPCs, then publish explicitly. Keep public QR behavior and unpublished-source
privacy intact. Concurrent edits must return a conflict, not replace newer content.

Current permission remains registered owner/admin. Future delegation should be
explicit capabilities for sermon authoring, bulletin draft editing, and publishing,
checked by both server actions and RLS/RPCs and recorded in audit logs. Do not grant
someone general administrator rights merely to submit a sermon. Until delegation
exists, do not promise ordinary members access to the proposed editor.

## Acceptance Checks for App Implementation

- Seattle Saturday/Sunday/Monday and year-boundary defaults; saved date/preacher preserved.
- Ready-sermon search/selection; date mismatch confirmation; pinned revision after edits.
- Unregistered, ordinary member, delegated editor, admin, owner permission boundaries.
- No public access to manuscript/draft; explicit publishing and concurrent-version conflict.
- No fabricated missing facts; partial retry preserves successes and human edits.
- Korean-source change invalidates old English; 형제/자매 stay unchanged.
- Time ordering, missing times, duplicates, recurrence, and deadline/event distinction.
- Mobile Korean/English, dark mode, keyboard operation, and draft recovery.
