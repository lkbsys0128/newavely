# Seasonal presentation

The existing seasonal calendar in `src/lib/seasonal-theme.ts` uses America/Los_Angeles
for both the first paint and the live screen. It updates on minute boundaries and on resume.

| Local dates, inclusive | In-app mark | Guest and member home |
| --- | --- | --- |
| December 1–28 | Star over hills | Snowy chapel, Luke 2:11 |
| December 29–January 1 | Sunrise | Waterfront, 1 Samuel 7:12 in dark mode or Isaiah 43:19 in light mode |
| Western Easter Sunday through the following Saturday | Hills and a sprout | Garden, Matthew 28:6 |
| Other dates or decorations disabled | Original | Standard layout |

The [Western Gregorian calendar](https://aa.usno.navy.mil/faq/easter) determines Easter.
Only January 1, 2027 has the original light-mode reset. Later seasons preserve the user's mode.
The “빛의 풍경” illustrations in `public/seasonal/brand` sit behind the original two-dot
Newave logo in the header and menu. They follow the app color scheme like the home illustrations
in `public/seasonal/home`. Print and forced colors omit the decorative background.
Keep the install guide, manifest, Apple touch metadata, favicon and push icons fixed.

Migration 066 stores the global preference. Active/care owners alone can edit it.
The browser's personal on/off choice takes precedence. On and auto follow the calendar.
Off and English sermon readers suppress both the mark decoration and the art.
The browser checks the global setting every five minutes while visible and keeps the last
confirmed setting on failure. The local clock needs no network request.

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
