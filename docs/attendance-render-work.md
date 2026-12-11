# Remove unused attendance render work

December 8, 2026. Independent branch based on main `739af917`.
No database, authorization, server-action, environment or production changes.

## Finding and change

`AttendanceManager` built an attendance-history index and an event trend whose
only consumer was an unused variable. Several current/aggregate attendance
counters were also calculated but never rendered. Group fallback counts were
calculated even when the server had already supplied their authoritative values.

Remove these unused computations and make the group fallback lazy. Keep the
existing daily graph, aggregate group statistics, date/group filters, current
roster count, optimistic state, role scopes and all write paths unchanged.
The reusable `attendance-index.ts` is retained: other server-side consumers still
use it. No general module rewrite, new cache or dependency is introduced.

The old index used `useMemo([localMembers])`: the eliminated traversal applies
on first render and changed-member renders, not every filter-only rerender.

## Evidence

The benchmark renders the actual complete component with React's production
server renderer. Only navigation, language-context lookup and server actions are
isolated; actions throw if invoked. The original index implementation is wrapped
for counting, and timing runs use a no-op counter. No real account data is loaded.

- 116 exact HTML equivalence cases: seven roles, server stats present/absent,
  selected/nonmatching date, two language contexts, two URL filter states, empty
  roster/event cases. This is rendering equivalence, not an authorization E2E test.
- A 50-member/104-event fixture removes 5,200 index-record visits per first render;
  a 300-member fixture removes 31,200. Index calls change from one to zero.
- Group server totals remain authoritative; local group calculations are still
  used when server stats are absent. Member-only rendering does not substitute
  server-wide stats. New unit coverage executes each role and the empty state.

Local warm SSR sample, Node 24.23.0 / React 19.2.6, main dependency set, 10 warmups,
40 samples per version per case, alternating before/after order. The recorded run
was performed after other test/build processes finished. Times are milliseconds:

| Members / events | Server stats | Before p50 | After p50 | Before p95 | After p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 50 / 104 | No | 1.415 | 0.997 | 1.628 | 1.229 |
| 50 / 104 | Yes | 0.711 | 0.465 | 0.804 | 0.543 |
| 300 / 104 | No | 6.697 | 4.033 | 7.162 | 4.390 |
| 300 / 104 | Yes | 2.984 | 1.689 | 3.389 | 1.951 |

Final confirmation run at `f7ece5f`; component source SHA-256
`4ffcbf272e05573d2a521db6bacd31252a5523baf8ea54d76e63876a6ead1fd0`.

These small local CPU improvements are not hosted route p95, browser INP, cold
start, DB latency or a production performance claim. Timing is informational,
not a flaky CI threshold. The deterministic regression is no unused index call
and unchanged output. A first run overlapped with tests and was discarded for
the timing table. Raw local output stays under `output/attendance-render/`.

## Checks

- Typecheck, 383 tests and Next 16.2.6 production build pass.
- Changed test/benchmark code lint passes. Dashboard's main baseline still has
  seven effect-state errors, addressed independently in PR #278, unchanged in
  this narrow PR. Warnings drop from 13 to four. Do not claim standalone whole-app
  lint success; verify the combined branch as well.
- Reused PR #278's local read-only screenshot probe: 32 management-view screens,
  390/1440px, light/dark, Korean/English preferences, no overflow, page errors or
  console errors. No writes or external browser requests are permitted.
  These synthetic previews do not replace hosted authenticated testing.

Reproduce with `NODE_ENV=production node scripts/audit/benchmark-attendance-render.mjs`.
`BASELINE_COMMIT` can select another local commit for a combined-tree comparison.
The report records source hashes as well as Git revisions so dirty-tree probes
are distinguishable from a committed build.

No SQL or environment changes are required. Review separately, combine with the
other approved changes and validate the final SHA before requesting production
approval. Hosted login validation remains deferred by the user.

## December 10 refresh

Merged current main `d4f3773` into this feature branch; implementation validated
at `4dd00fc`. The earlier measurements above remain historical, not current results.

- Standalone: typecheck, 392 tests (none skipped), and production build pass.
- All 116 exact HTML comparisons pass against current main.
- Standalone dashboard lint still has seven pre-existing errors addressed by
  #278; warnings fall to five. Other changed code is lint-clean. Keep this PR
  draft until #278 is integrated and the final release SHA is revalidated.

Fresh local production-SSR medians (ms), same synthetic fixture and sampling:

| Members / events | Server stats | Current main | This branch |
| --- | --- | ---: | ---: |
| 50 / 104 | No | 1.454 | 1.042 |
| 50 / 104 | Yes | 0.741 | 0.497 |
| 300 / 104 | No | 6.893 | 4.014 |
| 300 / 104 | Yes | 3.047 | 1.684 |

The removed index visits remain 5,200 and 31,200 respectively. These are local
render CPU measurements, not hosted response latency or a whole-page speed claim.

Local-only integration with #263, #264, #275 and #278 (`8348604`) also passes:

- 415 tests, typecheck, and production build.
- Changed-file lint across 27 code files: zero errors, five existing warnings.
- 116 exact HTML comparisons against the pre-#279 integrated tree `f7a311d`.
- Chrome StrictMode state probes for read marks, account changes, storage denial,
  draft resets, repeated export dialogs, and attendance transition locks.
- 48 read-only screens: 320/390/1440px, Korean/English, light/dark, attendance,
  members, groups and new-family. No horizontal overflow or browser errors.

The integration conflicts preserved #278's read-state hook and #275's real
member-row test loader while removing the unused index import. Browser probes
used synthetic data and blocked external requests and writes; they do not claim
authenticated hosted write verification. No production or database changes.
