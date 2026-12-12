# Dashboard Timestamp Hydration Review

## Root Cause

The authenticated home renders `MemberStatusBoard` inside an initially hidden
`PageView`. Hidden DOM is still hydrated. `formatStatusUpdatedAt` specified a
locale but no time zone, so UTC server rendering and a Seattle browser produced
different text for the same stored instant.

The development-only fixture uses synthetic data, not copied member data:
`/design-preview?view=dashboard&state=timestamp-hydration`.

With the server launched using `TZ=UTC`, the extension-free browser reproduced
the error at `MemberStatusBoard > time`:

- Server: `6. 29. 오전 6:30`
- Browser: `6. 28. 오후 11:30`
- Stored timestamp: `2026-06-29T06:30:00Z`

## Fix and Scope

Both `formatStatusUpdatedAt` and the matching `formatShortDateTime` now explicitly
use `America/Los_Angeles`. This covers status messages, feedback timestamps and
new-family submission/sync labels. The display includes year, date, time and the
current GMT offset (GMT-8 in winter, GMT-7 in summer). Stored timestamps, database reads, permissions,
invalid-value fallbacks and calendar DATE formatting are unchanged. No hydration
warning suppression or client-only rendering is added.
Mobile status cards show the timestamp on its own row instead of hiding it.

## Verification

- Same UTC-server fixture after the fix: no browser error logs; Updates tab works.
- Regression tests execute the actual component helpers in UTC, Los Angeles,
  Seoul and Honolulu host time zones and compare rendered time markup.
- Summer/winter date rollover, both DST transitions and invalid inputs covered.
- Typecheck passed; 481 tests passed; scoped ESLint has no errors (three existing
  unused-symbol warnings in dashboard.tsx).
- Production build passed with `npm run build -- --webpack` in the isolated
  worktree containing the same source fix and fixture, without database secrets.

Chrome also exposed a separate DOM mismatch from an injected `__endic_crx__`
extension element. The timestamp reproduction and successful fixed check used
the in-app browser without that extension. Browser extensions were not disabled
or changed. The production site has not received this follow-up fix yet.
