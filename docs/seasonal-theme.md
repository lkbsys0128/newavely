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
Mountains, village, snow ground, trees, star, snowman, nativity and lantern form
a separate inert foreground (z-index 1). Landscape objects use full opacity so
text passes behind their solid pixels, while transparent asset cutouts stay clear.
The village uses 50% opacity and 75% brightness in both scene modes. Mountains
use 50% brightness. The star uses 120% brightness and a gentle six-second stepped
twinkle in both modes, respecting reduced-motion and page visibility settings.
New browsers default to dark mode; an explicit saved light/dark choice is retained.
Controls and forms are above the characters (z-index 2); page-entry animation is
disabled to avoid trapping controls in an ancestor stacking context. Interactive
paint-contained cards with form controls lift as a unit without disabling their rendering optimization.
Ordinary hyperlinks follow the text layer behind the art; links alone do not lift
their cards. Decorative layers remain pointer-events:none, so links stay clickable.
End padding lets the final text scroll clear of characters: 144px on internal pages
(96px in short landscape), plus the safe-area inset. Full login scenery reserves
more end padding for larger sprites. No dedicated viewport strip is used.
On viewports up to 1100px, both art layers use a bottom-anchored 260px canvas
(plus safe-area inset) and a compositor transform instead of stretching with the
viewport. This reduces resizing/repainting during browser toolbar transitions;
it does not override native browser chrome animation or guarantee zero movement
on every mobile browser. No scroll listeners or per-frame JavaScript are added.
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
CSS support is implemented. Full-screen dialogs cover the scenery intentionally.
Ordinary text can pass behind characters at the lower corners as requested.

This change is for review only: no production deployment or merge was performed.
