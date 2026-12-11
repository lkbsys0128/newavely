# Safe data-loading errors

The application page gate renders a small allowlist of Korean/English guidance
instead of passing database messages, details, hints, or arbitrary error strings
to the browser. A generated reference is returned and logged with a safe error
category, without member IDs, email, SQL, tokens, or request bodies.

Deleted and inactive membership failures have a typed application error. Only
the deleted-account category shows the existing restoration-request form; text
from a database/provider cannot opt a user into that UI. The server action still
performs its existing independent authorization checks. Restoration feedback is
localized, and its textarea uses the existing management form styling.

## Validation (December 8, 2026)

- Typecheck and production build pass on Node 24.23.0 / Next 16.2.6.
- 378 tests pass, including raw diagnostic redaction, typed account categories,
  bilingual guidance and actual page-loader failure with a synthetic database.
- Changed-file ESLint passes without warnings.
- Local Playwright: 36 screens, 320/390/1440px, Korean/English, light/dark,
  unavailable/deleted/inactive states. No horizontal overflow or page errors;
  restoration form appears only for deleted accounts and accepts input.
- Screenshots and report: `output/data-errors/` (local, not committed).
- Reproduce with `scripts/audit/verify-data-error-ui.mjs`; it only permits a
  localhost server, isolates the browser profile and blocks external requests.
  `/design-preview/data-error` is development-only, with `notFound()` in builds.

## Scope and rollout

No migration, environment variable, permission change or external service is
needed. Review and separately approve application deployment; rollback is the
previous application build. No Production changes or restoration submissions
were performed. Existing public-content route handling and unrelated action
errors are outside this change; this is not a claim of global error redaction.

Safe logs deliberately contain no raw cause. Use the reference to correlate
the page failure with existing provider health and permission diagnostics;
do not reintroduce private diagnostic bodies into browser output or logs.

## December 10 refresh

Merged main `d4f3773`, preserving both current editor translations and new safe
error guidance. Fresh typecheck, 387 tests, targeted lint (no warnings), and
production build pass. All 36 Chrome screens pass again at 320/390/1440px,
Korean/English and light/dark for unavailable/deleted/inactive cases. Theme is
asserted and non-GET/HEAD requests are now blocked as well as external requests.
The restoration form accepts text only for deleted accounts; no request was
submitted. No raw diagnostics, horizontal overflow or page errors were observed.
No production, account, database, privilege or environment change was made.
