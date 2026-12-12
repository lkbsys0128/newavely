# Member and Profile UI Review

Date: 2026-12-12 (America/Los_Angeles)

## Scope

- Based on the unmerged Quiet Wave design branch / PR #296. No production merge, deployment or database changes.
- Newcomer sync is an accessible icon action; status feedback remains outside the hidden legacy sync view.
- Member creation is a header icon. Export stays permission-gated inside the settings menu. Include-inactive stays next to the roster count.
- Personal profile no longer links back to the dashboard. Native selects retain keyboard behavior with an inset chevron and text padding; forced-colors restores native appearance.
- Personal attendance reuses the existing rate calculation and inclusive date filters. Compact date tiles distinguish present, absent, excused and unconfirmed, with selectable record details. Duplicate event dates are combined without deleting source records.
- Profile pictures use a silhouette, five preset avatars or a square-cropped JPEG/PNG upload. Desktop hover/focus shows name/group/picture; selecting the avatar opens the existing member detail interface.
- At the user's explicit request, registered members share only name/group/picture. Existing contact, notes and attendance scopes are unchanged. Pending, inactive, blocked and anonymous accounts cannot read stored pictures.

## Data and Security

- `069_member_avatars.sql` creates a private bucket and self-service save RPC, with optimistic conflict detection and atomic audit logging.
- Generic member updates cannot replace the reserved avatar field. Roster export excludes it, and account merges preserve the survivor's picture rather than copying another person's picture.
- Original images are reduced in the browser and decoded/re-encoded on the server with `sharp` 0.34.5, stripping metadata and enforcing dimension, type and byte limits.
- Delivery uses user-authenticated Storage RLS through an inline, no-store image route. No public signed links or service-role bypass.
- Old/staged object cleanup is best-effort. A network failure may leave an orphaned private object; Storage objects are not covered by a DB-only backup.

## Verification

- `npm run typecheck`: passed.
- `npm test`: 474 passed, including actual image decoding/re-encoding, mocked action/Storage error paths, and isolated PGlite policy/RPC/audit tests.
- `npm run lint:changed`: no errors; seven pre-existing unused-code warnings in `actions.ts` and `dashboard.tsx`.
- `npm run build`: passed locally, without deployment.
- Chrome/Playwright: 60 view/width/theme/language combinations across members, newcomers and profile at 320, 390, 430, 768 and 1440px, both light/dark and Korean/English. No document horizontal overflow or browser runtime errors.
- Interactions checked: settings menu and Escape, add-member view, inactive filter, avatar dialog/preset/Escape, attendance dates and invalid custom range, select chevron inset.
- Local screenshots: `/tmp/newavely-profile-evidence/`.

## Remaining Integration Check

No hosted DB or Storage was changed. Before release, apply 069 to the non-production Supabase project and verify a real signed-in upload/save/reload and cross-account picture read, including pending/anonymous denial. Review the UI before merging the design dependency and this feature. Do not treat mocked Storage tests as hosted end-to-end verification.

Local visual preview: `http://localhost:3291/design-preview?view=profile#attendance-history`. The design-preview route is development-only and does not appear in deployed production builds.
