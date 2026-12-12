# Quiet Wave Refactor Review

## Scope and baseline

Base: `b9c363f` (main). Work is isolated from the user's existing worktree. Production deployment and merge are explicitly excluded.

The route inventory covers home, bulletin and English sermon reader, prayer, links, profile/member detail, members, groups, attendance, calendar, new-family, feedback, permissions/audit and sermons. The shared layout uses Next App Router server rendering with LanguageProvider, seasonal settings, role-filtered navigation and page transitions. Most working views use dashboard components and the editorial/editor style layers; bulletin/prayer use dedicated readers and editors. Existing auth gates, RPCs and role policies are retained.

Findings:

- Five style layers mixed base, seasonal and interaction colors; Christmas replaced the whole UI palette.
- Seasonal objects occupied 140px in the measured quiet-scene fixtures. Legacy full-scene reserve tokens were 224px and 344px on ultrawide screens.
- Home was a centered motto block without a published edition entry; bulletin repeated date metadata without a strong visual entry point.
- Some page sections and nested surfaces still used borders, shadows and hover transforms despite the newer document-style editors.

## Implemented

- Adopted the supplied guide verbatim as `DESIGN.md`, appended an implementation map, and linked it in `AGENTS.md`.
- Integrated semantic palette and control boundaries into existing tokens; common presentation in `quiet-wave.css` distinguishes reading and working layouts.
- Added six-path Wave Line and date typography; connected home only to the public latest bulletin snapshot. Empty/error states have no fabricated date.
- Reduced existing fixed art to 48/64/80px and 32px in short landscape; preserved all original assets, settings, LA season timing, snow and lighting animation.
- Existing editors hide decoration; short-height save bars no longer cover input fields. No added fonts or dependencies, database changes or save/permission changes.

## Evidence

Local screenshots and measurements are in `/tmp/newavely-quiet-wave-evidence/`:

- `before/` and `after/`: home, bulletin, prayer, groups, dashboard at 390/1440px in light/dark.
- `validation/`: responsive matrices and English mobile/editor/landscape screenshots.
- Quiet scene measurement: 390px, 140 -> 48px; 1440px, 140 -> 80px. Bottom reserve: 144 -> 72px mobile; 144 -> 104px desktop.

These are local development fixtures without production credentials. They contain sample data, not private roster exports.

## Verification

Validation completed locally: TypeScript, 465 unit/regression tests, optimized production build, and 320 browser combinations (10 views x 8 widths x 2 themes x 2 languages). Additional checks covered landscape, menu overlays, reduced motion, season off, empty/error editions and editor focus with a reduced viewport. ESLint has no errors and one pre-existing external-image warning. Color checks cover normal text on canvas/surface and functional form boundaries; these do not constitute a complete accessibility audit.

The original nine seasonal SVGs total 10,326 bytes and are unchanged. Wave Line adds a 509-byte TSX source, not another image download. No new font requests, runtime animation loops or dependencies were added. Laboratory screenshots are not field performance measurements.

## Limitations

- Actual iOS/Android keyboards, Safari browser-chrome movement, screen-reader announcements and hardware-specific pixel rasterization need device review. Browser viewport resizing and DPR 1/2/3 are laboratory checks only.
- Authenticated views use existing development fixtures; no production login, database write, paid AI request or public posting was performed.
- Full live database latency, field LCP/INP/CLS and complete WCAG 2.2 AA conformance are not claimed. Static color-pair checks and browser keyboard/overflow checks are included.
- The existing externally sourced bulletin `<img>` keeps its current behavior and ESLint optimization warning; changing that media contract is outside this design change.
- Only Christmas assets currently exist. Other seasons are not fabricated for this refactor.
