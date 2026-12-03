# Seasonal presentation

The Christmas scene is a decorative layer, not a replacement for application UI.
`src/lib/seasonal-theme.ts` owns the season registry and America/Los_Angeles
calendar. December activates Christmas automatically. The menu's seasonal select
offers auto/on/off, stored per browser in `newavely-seasonal-theme`. Off removes
the scene and scoped palette. It is not a global administrator setting.

`SeasonalTheme` mounts in the shared layout. Signed-out home uses the full scene;
other routes use smaller, quieter decorations behind a transparent page canvas.
The body and sky share `--bg` in both modes. Cards and form fields retain their
opaque surfaces. The fixed bottom scenery has a dedicated viewport strip, while
the app shell scrolls above it. Characters retain full opacity; secondary scenery
is quieter. The strip is 144px on internal pages (96px in short landscape), plus
the safe-area inset. Full login scenery reserves more room for larger sprites.
The development-only `/design-preview/seasonal` route previews the full scene.
Future seasons can extend the registry/type and supply another scoped scene.

## Assets and animation

Nine original SVG assets in `public/seasonal/christmas/` total 10,326 bytes.
They use crisp edges and integer sprite scales. Mountains and ground repeat
horizontally rather than stretching. Trees, lights, village, snowman, presents,
lantern, Jesus/manger and star are independent layers. The sky is CSS.
No usable reference attachment was available; these are original interpretations
of the written brief, not extracted assets.

Snow uses 24 CSS particles (10 mobile, 6 short landscape), with linear movement.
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
CSS support is implemented. Full-screen dialogs may cover the scenery intentionally;
ordinary page content is clipped to the scroll viewport above the landscape.

This change is for review only: no production deployment or merge was performed.
