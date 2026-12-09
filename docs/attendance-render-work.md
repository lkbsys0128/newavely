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
