# Seasonal presentation

The Christmas scene is a decorative layer, not a replacement for application UI.
`src/lib/seasonal-theme.ts` owns the season registry and America/Los_Angeles
calendar. December activates Christmas automatically. Active/care owners alone see
the menu's site-wide auto/on/off control. Migration 066 stores a singleton setting;
public reads expose only preference/version, and writes use an owner-only audited,
version-checked RPC. Apply 066 before app deployment. No new environment variables.
Old per-browser seasonal preferences are ignored. Language and dark mode remain personal.
The server renders the initial global preference; visible pages poll every minute
and on returning to the tab. Saves apply immediately in the owner's page.
During a polling outage the last confirmed setting remains; initial read failure
falls back to auto and disables saving. Off removes the scene and scoped palette.

`SeasonalTheme` mounts in the shared layout. Signed-out home uses the full scene;
other routes use smaller, quieter decorations behind a transparent page canvas.
The body and sky share `--bg` in both modes. Cards and form fields retain their
opaque surfaces. Only the flat sky is behind normal scrolling content (z-index -1).
The inert foreground (z-index 2) covers scrolling text only under solid pixels.
The 30px mobile landscape sits above the dock and follows its existing slide.
Tablet and desktop reserve 56px and 68px respectively; short landscape uses
32px. Safe-area padding and end-of-page space keep the last controls reachable.
Dialogs and focused fields clear the art. No scroll listeners or per-frame
JavaScript are added by the scene.
The development-only `/design-preview/seasonal` route previews the full scene.
Future seasons can extend the registry/type and supply another scoped scene.

## Assets and animation

The Seattle harbor uses six local PNGs in `public/seasonal/christmas/` plus
the original SVG snowman, lantern, star and nativity. The ridge repeats, but
the 260 x 30 harbor and its two aligned window masks appear just once. Keep
the water clear for the ferry's 102-pixel crossing. CSS moves the sprite in
12 seconds each way and reverses its wake at each shore. The windows brighten
on staggered 6s and 8s cycles. The earlier SVG landscape remains in the repo.
Run `scripts/audit/measure-seasonal-rendering.mjs` against a local production
build to check motion, pause and screen bounds.

Snow uses up to 24 CSS particles (10 mobile, 6 short landscape). Each flake
keeps its 20-34 second travel time with 30 CSS position steps per second.
This does not cap the page frame rate or introduce JavaScript animation timers.
Lights, star and lantern use restrained opacity animation. Hidden documents pause
animations. Reduced-motion CSS removes animation and falling snow. Decorations
are aria-hidden, non-interactive, fixed, and never cover controls. No dependencies,
database migrations, environment variables, or authentication changes are needed.

## Verification (2026-12-02)

- Typecheck passed; all 291 tests passed.
- Scoped ESLint passed using `eslint.seasonal.config.mjs`.
- Production webpack build passed.
- Browser screenshots: 320, 390, 430, 768, 1024, 1440, 1920, 2560 and 3440px,
  both light and dark. No horizontal overflow; sprites loaded and character bounds
  stayed inside the viewport. Ground spans the viewport excluding its scrollbar.
- Landscape 844x390 and 932x430: no horizontal overflow.
- Seasonal off removes scene and restores base accent; on restores scene.
- Prayer preview loads in quiet mode; sharing remains operable.
- Date boundary, blocked storage, contrast, reduced-motion CSS and hidden-page
  pause wiring are covered by regression tests.

Screenshots and viewport measurements are in `/tmp/newavely-pixel-christmas/`.
Native OS reduced-motion emulation and real-device safe-area/browser-toolbar
testing were not available in this browser interface. These remain review checks;
CSS support is implemented. Full-screen dialogs cover the scenery intentionally.
Ordinary text can pass behind characters at the lower corners as requested.
