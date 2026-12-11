# Seasonal preference initialization

The seasonal provider initially used the site default before its storage effect
loaded the visitor's personal choice. The child's effect could briefly activate
the scene despite an existing OFF choice, requesting decorative assets before
removing them. The pre-paint bootstrap already respected the choice; the React
effect temporarily overrode it.

The provider now exposes readiness after reading storage, including a failed or
blocked storage read. The scene does not modify the bootstrap result, start its
timer, or mount image elements before readiness. Server/client initial markup
stays the same. The on/off controls, owner-only global write, calendar timezone,
cross-tab updates, reader exclusions, visibility pause and reduced-motion CSS
are unchanged. No migration, environment setting or dependency is added.

## Evidence (December 8, 2026)

- Main-based branch: 376 tests, typecheck, changed-file lint and build pass.
- New tests execute provider initialization for on/off/missing/invalid/blocked
  storage and ensure the scene does not access browser state before readiness.
- Local production build browser check: 390x844, 844x390, 1440x844, both on/off,
  4x CPU throttling, external network blocked, isolated Chrome profiles.
- Before: OFF still requested 9 assets / 10,326 decoded bytes in portrait and
  desktop, 8 assets / 9,728 bytes in landscape. After: OFF requested zero.
- ON retains 10/6/24 visible snow particles respectively. Reduced motion hides
  snow and removes foreground animations; synthetic visibility events pause
  animations. Cross-tab storage changes enable and disable the scene.
- No horizontal overflow or page errors in the six cases.

The before measurement used the local integration build on Next 16.5.1; this
independent branch also passed on Next 16.2.6. Request-count behavior is directly
asserted. Do not infer latency savings from cross-version frame timings. The
integration build is rechecked separately with the same dependency versions.
This is a small transfer/initialization correction, not a demonstrated major
performance bottleneck or a real-device battery/field Web Vitals result.

The reproducible browser probe is supplied separately in the operations audit
PR as `scripts/audit/measure-seasonal-rendering.mjs`. Use a localhost build and
`EXPECT_NO_OFF_ASSETS=true`; reports/screenshots stay under local `output/`.

Review before deployment. Rollback is the previous application commit; no data
rollback is required. No Production change was made for this verification.

## December 10 refresh

Merged current main `d4f3773`. Fresh typecheck, all 385 tests, targeted lint and
production build pass. The localhost production Chrome probe again passes all
six on/off cases at 390x844, 844x390 and 1440x844 with 4x CPU throttling.
OFF makes zero seasonal requests/bytes in all three sizes. ON retains 10/6/24
snow particles; reduced-motion, synthetic visibility pause and cross-tab choice
checks pass with no overflow or page errors. These short local samples remain
distinct from real mobile battery, GPU or field performance evidence. No
production theme preference or environment setting was changed.
