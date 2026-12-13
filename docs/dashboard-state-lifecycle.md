# Dashboard state lifecycle follow-up

December 8, 2026. Independent review branch based on main `739af917`.
No production, database, provider, environment or authorization changes.

## Changes

- Derive the Sheets completion dialog from the current action result and the
  dismissed result. A new export to the same URL can reopen it. No effect-driven
  extra state commit is required.
- Remove redundant group-delete success closing: the confirmation already closes
  on submit. A late result must not dismiss a different newly opened dialog.
- Keep a new-family status draft tied to applicant ID and server status. A guarded
  render-time adjustment resets on selection/status changes, before stale values
  are committed. Unrelated renders preserve edits.
- Derive visible attendance pending IDs from transition state. Synchronous member
  locks still clear only after the React transition completes, not merely when
  one HTTP request finishes. Other members remain independently clickable.
- Use an external-store subscription for attendance read marks. Initialize and
  normalize storage safely, mark same-date events together, observe local and
  cross-tab changes, and isolate keys by user. Storage denial never blocks entry.
- Event deletion still navigates after success; do not clear modal state just
  before leaving the page.

These remove seven existing `react-hooks/set-state-in-effect` errors without rule
suppression, timers, changes to write authorization, or shared server caches.
Thirteen unrelated dashboard warnings remain. This is not a measured production
latency improvement or a complete dashboard decomposition.

## Validation

- Node 24.23.0, Next 16.2.6: typecheck, 380 tests and production build pass.
- Changed code lint: zero errors; the thirteen existing dashboard warnings remain.
- `scripts/audit/verify-dashboard-state.mjs`: real React StrictMode and production
  storage hook in Chrome; cross-tab merge, new-event unread state, account switch,
  storage denial, applicant draft resets, repeated export results, simultaneous
  member transitions, duplicate lock rejection and unmount. The other state blocks
  are extracted verbatim from the component into a synthetic harness; no real
  server action is invoked.
- `scripts/audit/verify-dashboard-state-ui.mjs`: 32 read-only local preview screens,
  attendance/members/groups/new-family, 390/1440px, Korean/English preference and
  light/dark. HTTP 200, no horizontal overflow, page errors or console errors. Existing Korean
  page content remains Korean where not yet localized. Synthetic empty events
  and empty new-family lists do not establish authenticated editing E2E.
- Screenshots and report are local under `output/dashboard-state/`, not committed.
  Spot inspection includes mobile dark attendance and desktop light members.
  The initial screenshot run produced hydration warnings because Playwright hid
  input carets before hydration. Rerunning with `caret: "initial"` and console-error
  assertions removed this test-induced DOM mutation; all 32 screens passed.

The browser scripts accept `PLAYWRIGHT_MODULE` and `BROWSER_EXECUTABLE`; the UI
script requires a credential-free localhost dev server (`UI_URL`, default port
3188). UI writes and external browser requests are blocked. No real Sheets export,
attendance write, hosted login, or private account data is used. Hosted login
verification remains explicitly deferred by the user.

## December 10 refresh

Merged main `d4f3773` into the feature branch, retaining the document-style editor
and mobile-modal fixes. The standalone tree passes typecheck, **389 tests**
(none skipped), and the production build on Node 24.23.0 / Next 16.2.6.
All seven changed code files have zero lint errors. The dashboard's 14 remaining
warnings match current-main warning categories; no rules were suppressed.

The real React StrictMode browser probe passed again for account switches,
cross-tab read marks, storage denial, status drafts, repeated exports, concurrent
member locks and unmount. Every browser context now blocks external requests.

The read-only UI probe now verifies 320/390/1440px, light/dark and Korean/English
preferences: **48 screenshots**, HTTP 200, no document horizontal overflow, no
page/console errors. It explicitly checks the actual theme attribute and localized
brand label instead of assuming the requested preferences applied. Existing
untranslated page text stays Korean. Screenshots were visually spot-checked for
390px dark attendance, 1440px light members and 320px light new-family pages.
The development server still reports a nonfatal above-fold logo loading warning;
this is not a field LCP measurement or complete accessibility audit.

Local integration with #263, #264 and #275 passes **406 tests**, typecheck,
production build, and the exact `lint:changed` command against main `d4f3773`:
24 changed code files, zero errors, 14 existing warnings. This resolves #275's
known dashboard lint blocker in the combined tree. #275 alone still needs this
change first; no CI exception or type suppression was added.

No production merge/deployment, database action, secrets change or real attendance
write was performed. Hosted authenticated E2E remains separate from these local
synthetic checks. The temporary local UI server was stopped after verification.
