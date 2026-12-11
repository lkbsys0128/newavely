# Prayer status polling: visibility scheduling

## Scope and evidence

Base: `739af91790e0c0d02320ce9cab75a4c614cda36d`. Local checks on December 8, 2026,
Node 24.23.0. This change does not modify Production, SQL, authorization, provider
requests, workflow execution, capability tokens, cancellation RPCs, or persistence.

The existing prayer panel already serializes actions and avoids status requests
while the document is hidden. It is not an overlapping-request or hidden-network
polling defect. However, it wakes a timer every 15 seconds while hidden and may
wait for that timer after the user returns. A queued status read also only checked
cancellation, not visibility or a mutation that began while it waited in the queue.

Bulletin generation is an awaited action, not a polling loop; it is unchanged.

## Change

- A small visibility scheduler owns one timer and one visibility listener.
- Hidden documents have no scheduled timer. Existing in-flight reads are allowed
  to finish; their results are still protected by the panel's cancellation guard.
- Returning to the document runs an overdue check immediately. A not-yet-due
  check retains its remaining delay, including error backoff; repeated focus
  changes cannot accelerate retry attempts or overlap requests.
- Before a serialized status action starts, the panel rechecks visibility,
  cancellation, and mutation state.
- Terminal states and effect cleanup remove timers and listeners. Unexpected
  scheduler callback errors stop polling instead of creating a retry loop.
- Existing first delay (5 seconds), normal delay (8 seconds), mutation delay
  (15 seconds), failure backoff (10/20/30 seconds), five-failure cutoff, and
  20-minute wall-clock deadline remain. Hidden time still counts toward expiry.
- Server generation continues independently when the page is hidden or closed.

## Validation

`test/visible-polling.test.mjs` executes the scheduler and the actual panel polling
effect using an isolated VM, synthetic actions, and a deterministic clock:

- Ten hidden minutes: zero timer callbacks and zero status calls; one overdue
  check immediately after returning.
- Hiding removes an existing timer; short visibility changes preserve backoff.
- Ten hide/show cycles during a pending read do not start another read.
- Reads completing while hidden do not restart a timer.
- Unmount/selection cleanup ignores late results and cannot restart polling.
- Queued actions recheck visibility immediately before calling the server.
- Existing expiry, five-error limit, and all four terminal states are preserved.

Initial validation: 385 tests passed; typecheck and production build passed.
Combined integration exposed the pre-existing initial-list `set-state-in-effect`
error to the changed-file lint gate. List loading now starts inside the serialized
request callback, duplicate list refreshes are coalesced, and queued reads skip
unmounted panels. Three behavioral tests cover loading timing, duplicate callers,
unmount, and retry after failure. Polling depends on primitive ID/status values
without restarting on every result object. No lint suppression was added.

Follow-up validation: the panel, helper, tests, and audit script pass ESLint.
The combined optimization tree passes 436 tests, typecheck, and production build;
its changed-file lint has zero errors and three existing image warnings outside
this panel. The independent PR also passes 388 tests, typecheck, targeted ESLint,
and its own production build after the follow-up.

Browser smoke script: `scripts/audit/verify-prayer-polling-ui.mjs`, using the
development-only fixture at `/design-preview?view=prayer-generation&state=running`.
It checks 320/390/1440px light/dark, cancellation, retained copied inputs, completed
history selection, browser errors, and overflow. Screenshots and report are local
under `output/prayer-polling/`, not committed. Dependencies can be supplied with
`PLAYWRIGHT_MODULE` and `BROWSER_EXECUTABLE`; `UI_URL` is localhost-only.

These are synthetic lifecycle checks, not a real OpenAI generation or DB save.
The existing hidden-tab network request count was already zero, so no API-cost
or server-latency reduction is claimed. The benefit is fewer browser timer
wakeups and prompt refresh when an overdue check becomes visible again.

## Rollout and rollback

Review this independent draft PR before merging. No migration, secret, feature
flag, or deployment setting is needed. After separately approved deployment,
check an existing active request, switch away and return, then cancel it if
appropriate. Do not create paid generation requests solely for this check.
Revert this commit to restore the previous timer behavior; persisted data and
background workflows are unaffected.

## December 10 refresh

Merged current main `d4f3773` at `390fb63` without conflicts. Fresh independent
checks pass: typecheck, 397 tests (none skipped), targeted lint (zero errors or
warnings), and production build. Scheduler and actual panel-effect regression
tests re-exercise hidden timer removal, due checks, retry delays, queued guards,
unmount, expiry, terminal states, and coalesced list reads.

Expanded the Chrome fixture probe to 12 combinations: 320/390/1440px,
Korean/English preferences, light/dark. Actual locale/theme are asserted; cancel,
copied-input editing and completed-history selection pass without overflow or
page errors. All external and non-GET/HEAD requests are blocked. The panel's
existing Korean copy is unchanged; this is not a full translation claim.

Local-only combined tree `242b53c` includes #263/#264/#265/#275/#278/#279 plus
this change. Its 432 tests, typecheck and production build pass. Changed-file
lint checks 43 code files with zero errors and eight existing warnings outside
the polling changes. No production deployment, database change or paid AI call.
The earlier counts above describe historical runs, not this refresh.
