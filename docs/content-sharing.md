# Content sharing

The common PageShare dialog uses the browser's Web Share API (device chooser, which may include KakaoTalk). No Kakao SDK, account changes, automatic send, backend endpoint, or external requests are introduced. Copy text and copy link are separate actions; unsupported browsers or clipboard denial retain a manual selection path. The existing prayer and bulletin QR codes remain available.

- Latest published bulletin: displayed worship order and announcement text, stable link and QR. Individual announcements and calendar events share only on that public edition; no draft or personal note contents.
- Latest prayer meeting: program titles, song title and reading reference, stable link and QR. Historical requests keep the existing fixed latest-meeting link. Private prayer sharing, attendance and leader details are excluded.
- Worship cue sheet: the authorized running order, timing, role, notes and permitted notice titles. Draft status is explicit. Link remains access-controlled.
- Confirmed music setlist: existing rehearsal text (titles, keys, arrangement, memo); lyrics and source document URLs are excluded. Editing/draft copy remains unchanged.
- Published MC script and approved announcements: text and protected date-specific link. Unapproved announcement review handoff is link-only. Existing access rules remain in force.
- Calendar: title/date/time only for actual non-birthday events, no private descriptions/contact data. Public bulletin link when applicable. Public resource links may use the same dialog.

Files are not attached by this feature; no signed URLs are created or shared. Users choose recipients themselves, and internal text carries a recipient warning. KakaoTalk availability depends on the device and installed apps. A real mobile device should test the chooser and manual clipboard fallback; desktop environments may only support copy.

Hobby/Pro impact: client-side selection and formatting only, no new server requests, polling, storage, database, auth or deployment settings. CPU impact not measured, expected negligible.
