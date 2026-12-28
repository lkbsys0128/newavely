# Member and Profile UI Review

Date: 2026-12-12 (America/Los_Angeles)

## Scope

- Based on the unmerged Quiet Wave design branch / PR #296. No production merge, deployment or database changes.
- Newcomer sync is an accessible icon action; status feedback remains outside the hidden legacy sync view.
- Member creation is a header icon. Export stays permission-gated inside the settings menu. Include-inactive stays next to the roster count.
- Personal profile no longer links back to the dashboard. Native selects retain keyboard behavior with an inset chevron and text padding; forced-colors restores native appearance.
- Personal attendance reuses the existing rate calculation and inclusive date filters. Compact date tiles show present, absent or excused. Missing marks count as absences for existing events, with selectable record details. Duplicate event dates are combined without deleting source records.
- Profiles use a silhouette or twenty faith-themed avatars (cross, church, Bible, fish, wheat, grapes, heart, prayer, flame, sunrise, rainbow, anchor, crown, star, gift, praise, shield, footsteps, lamp, sprout). There is no photo upload or delivery route. Desktop hover/focus shows name/group/avatar; selecting the avatar opens the existing member detail interface.
- At the user's explicit request, registered members share only name/group/avatar. Existing contact, notes and attendance scopes are unchanged.
- The landing cover aligns the motto and weekly edition, with consistent link columns, quieter spacing and a full-width sign-in action. Wave Line and the seasonal landscape are preserved.
- Calendar reads the latest published bulletin via its public RPC. Dates, normalized titles and times deduplicate imported/manual rows without deleting stored events. Distinct timed sessions remain visible. Draft and hidden sections are excluded. Publishing or deleting a bulletin invalidates the calendar page.

## Data and Security

- `069_member_avatars.sql` creates only the self-service save RPC/guard, with preset validation, optimistic conflict detection and atomic audit logging. The earlier upload-capable migration was never applied; it has been replaced before release.
- Generic member updates cannot replace the reserved avatar field. Roster export excludes it, and account merges preserve the survivor's avatar.
- No storage configuration, photo-processing dependency, public avatar URL or service-role bypass is needed.

## Verification

- `npm run typecheck`: passed.
- `npm test`: 478 passed, including preset-only actions, calendar deduplication/public projection and isolated PGlite RPC/audit tests.
- ESLint on the current changed code/tests: no errors; three pre-existing unused-code warnings in `dashboard.tsx`.
- `npm run build`: passed locally, without deployment.
- Chrome/Playwright: 100 view/width/theme/language combinations across members, newcomers, profile, landing and calendar at 320, 390, 430, 768 and 1440px, both light/dark and Korean/English. No document horizontal overflow or browser runtime errors.
- Interactions checked: settings menu and Escape, add-member view, inactive filter, twenty-avatar dialog/preset/Escape (no file input), attendance dates and invalid custom range, select chevron inset, landing links and bulletin event rendering.
- Local screenshots: `/tmp/newavely-profile-evidence/`.

## Hosted Integration Check

- Applied 069 to the isolated `newavely-preview` project. Feature Preview environment is branch-scoped to that DB; external writes and paid AI are disabled. The exact auth callback was added with approval.
- Real Google login, preset save, reload persistence, reset to silhouette and two audit entries passed in Chrome.
- Synthetic bulletin draft schedules remain absent; publishing displays the December 15 event once at 19:00, with a working detail-to-bulletin link.
- Hosted two-account transaction testing found that existing raw-member RLS correctly hides other accounts. Added a dedicated registered-member directory RPC returning only ID/name/group/avatar; raw RLS remains unchanged. Both accounts read each other's presets through the directory, self-save succeeds, pending/anonymous calls are denied, and audit assertions pass. All synthetic accounts and their changes were rolled back.
- The directory merge preserves accessible full records and supplies only masked entries for RLS-hidden records. It is scoped to members/groups and does not feed global statistics.
- Two simultaneous Google browser sessions were not used; cross-account authorization was verified at the hosted database role/claim boundary plus application projection tests.

Local visual preview: `http://localhost:3291/design-preview?view=profile#attendance-history`. The design-preview route is development-only and does not appear in deployed production builds.
