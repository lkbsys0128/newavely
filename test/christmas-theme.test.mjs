import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import vm from "node:vm";
import { loadTsModule } from "./load-ts-module.mjs";

const { resolveSeasonalTheme, parseSeasonalPreference, seasonalBootstrapScript, isSeasonalThemeExcluded } = loadTsModule("../src/lib/seasonal-theme.ts");

test("sermon readers never activate seasonal artwork, even when globally enabled", () => {
  for (const pathname of ["/bulletin/sermon", "/bulletin/sermon/2026-12-06"]) {
    assert.equal(isSeasonalThemeExcluded(pathname), true);
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(seasonalBootstrapScript("on"), { document, location: { pathname }, Date, Intl });
    assert.equal(document.documentElement.dataset.season, "none");
  }
  assert.equal(isSeasonalThemeExcluded("/bulletin"), false);
  assert.equal(isSeasonalThemeExcluded("/prayer"), false);
  assert.match(component, /if \(!personalReady \|\| !enabled \|\| excluded\) return null/);
  assert.match(component, /\[preference, excluded, personalReady, pathname\]/);
});
const css = readFileSync(new URL("../src/app/christmas-theme.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const component = readFileSync(new URL("../src/components/seasonal-theme.tsx", import.meta.url), "utf8");

test("winter waterfront covers December and the Seattle New Year holiday", () => {
  for (const [date, expected] of [
    ["2026-12-01T07:59:59Z", "none"], ["2026-12-01T08:00:00Z", "christmas"],
    ["2027-01-01T07:59:59Z", "christmas"], ["2027-01-01T08:00:00Z", "christmas"],
    ["2027-01-02T08:00:00Z", "none"],
    ["2026-07-01T12:00:00Z", "none"],
  ]) assert.equal(resolveSeasonalTheme(new Date(date)), expected, date);
  assert.equal(resolveSeasonalTheme(new Date("2026-07-01"), "on"), "none");
  assert.equal(resolveSeasonalTheme(new Date("2026-12-15"), "off"), "none");
  assert.equal(parseSeasonalPreference("invalid"), "auto");
});

test("first-paint bootstrap follows the site default until a personal choice is saved", () => {
  for (const date of ["2026-12-01T07:59:59Z", "2026-12-01T08:00:00Z", "2027-01-01T08:00:00Z"]) {
    for (const preference of ["auto", "on", "off", "invalid"]) {
      const document = { documentElement: { dataset: {} } };
      const FixedDate = class extends Date { constructor() { super(date); } };
      vm.runInNewContext(seasonalBootstrapScript(preference), { document, Date: FixedDate, Intl, localStorage: { getItem: () => null } });
      assert.equal(document.documentElement.dataset.season, resolveSeasonalTheme(new Date(date), parseSeasonalPreference(preference)));
    }
  }
  const document = { documentElement: { dataset: {} } };
  vm.runInNewContext(seasonalBootstrapScript(), { document, Date, Intl, localStorage: { getItem: () => { throw new Error("blocked"); } } });
  assert.equal(document.documentElement.dataset.season, resolveSeasonalTheme(new Date()));
});

test("personal theme choices override defaults without granting global write access", () => {
  const December = class extends Date { constructor() { super("2026-12-12T12:00:00Z"); } };
  for (const personal of ["on", "off", "invalid", null]) {
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(seasonalBootstrapScript("off"), { document, Date: December, Intl, localStorage: { getItem: () => personal } });
    assert.equal(document.documentElement.dataset.season, personal === "on" ? "christmas" : "none");
    vm.runInNewContext(seasonalBootstrapScript("on"), { document, location: { pathname: "/bulletin/sermon/2026-12-06" }, Date, Intl, localStorage: { getItem: () => personal } });
    assert.equal(document.documentElement.dataset.season, "none");
  }
  const nav = readFileSync(new URL("../src/components/navigation-tools.tsx", import.meta.url), "utf8");
  assert.match(nav, /<PersonalSeasonalControl compact \/>/);
  assert.match(nav, /canManageSeasonal && <SeasonalThemeControl/);
  const personalControl = component.slice(component.indexOf("export function PersonalSeasonalControl"));
  assert.doesNotMatch(personalControl, /saveSeasonalSetting/);
  assert.match(personalControl, /disabled=\{excluded\}/);
  assert.match(personalControl, /value=\{excluded \? "off" : controlValue\}/);
  assert.doesNotMatch(component, /option value="(?:auto|default)"/);
  assert.equal((component.match(/option value="on"/g) ?? []).length, 2);
  assert.equal((component.match(/option value="off"/g) ?? []).length, 2);
});

test("theme is opt-in scoped and preserves logo, typography and semantic status colors", () => {
  assert.doesNotMatch(css, /--danger\s*:|--accent-2\s*:|font-family\s*:/);
  assert.doesNotMatch(css, /filter\s*:/);
  const nav = readFileSync(new URL("../src/components/navigation-tools.tsx", import.meta.url), "utf8");
  assert.match(nav, /className="newave-logo"/);
  assert.doesNotMatch(nav, /christmas-mark|Snowflake/);
  assert.match(layout, /<SeasonalTheme signedIn=\{signedIn\}/);
  assert.match(css, /:root\[data-season="christmas"\]/);
  assert.match(css, /\.christmas-scene \{ display: none; \}/);
  assert.doesNotMatch(css, /(?:^|\n):root\s*\{/);
});

test("seasonal brand landscapes are local, mode-aware backgrounds for the original mark", () => {
  for (const file of ["starlight", "sunrise", "sprout"]) {
    const path = "/seasonal/brand/" + file + ".svg";
    assert.ok(css.includes('background-image: url("' + path + '")'));
    const svg = readFileSync(new URL("../public" + path, import.meta.url), "utf8");
    assert.match(svg, /viewBox="0 0 176 176"/);
    assert.match(svg, /prefers-color-scheme:\s*dark/);
    assert.doesNotMatch(svg, /<script|<foreignObject|<image|href=|onload=/i);
  }
  assert.doesNotMatch(css, /--logo-image:|\.brand::after/);
});

test("decorations are inert, paused when hidden, and disabled for reduced motion and print", () => {
  assert.match(component, /aria-hidden="true"/);
  assert.match(component, /length: 24/);
  assert.doesNotMatch(component, /Math.random|requestAnimationFrame/);
  assert.match(component, /visibilitychange/);
  assert.match(component, /clearTimeout/);
  assert.doesNotMatch(component, /setInterval/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /animation: none !important/);
  assert.match(css, /animation-play-state: paused !important/);
  assert.match(css, /nth-child\(n \+ 11\)/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /orientation: landscape/);
});

test("snow sits between the page and foreground art and retains independent pause and density", () => {
  assert.match(component, /<\/div>\s*<div className="christmas-snow" data-intensity=\{intensity\} data-paused=\{paused\} aria-hidden="true"/);
  assert.match(css, /\.christmas-snow \{[^}]*position: fixed;[^}]*pointer-events: none;[^}]*z-index: 1;/);
  assert.match(css, /\.christmas-snow\[data-paused="true"\] \* \{ animation-play-state: paused !important;/);
  assert.match(css, /\.christmas-snow\[data-intensity="quiet"\] i:nth-child/);
});

test("fixed winter landscape shares the page background without opaque page masking", () => {
  assert.match(css, /\.christmas-sky \{[^}]*background: var\(--bg\)/);
  assert.match(css, /body \{ isolation: isolate; background: var\(--bg\)/);
  assert.match(css, /\.main-content \{ background: transparent; \}/);
  assert.match(css, /display: block; position: fixed; inset: 0;/);
  assert.match(css, /\.christmas-ground \{[^}]*bottom: 0;/);
  assert.doesNotMatch(css, /winter-sky-top|winter-sky-middle|winter-sky-bottom/);
});

test("winter artwork covers the app as a single layer and clears native overlays", () => {
  const foreground = component.split('className="christmas-scene christmas-foreground"')[1].split('className="christmas-snow"')[0];
  for (const object of ["mountains", "village", "ground", "trees", "star", "snowman", "nativity", "lantern"]) {
    assert.ok(foreground.includes(`christmas-${object}`), `${object} must be in front of text`);
  }
  assert.doesNotMatch(foreground, /christmas-sky/);
  assert.doesNotMatch(css, /\.christmas-(?:mountains|village|trees) \{[^}]*opacity:/);
  assert.match(layout, /<SeasonalTheme signedIn=\{signedIn\} \/>\s*<div className="app-shell editorial-shell">/);
  assert.match(css, /\.app-shell \{ isolation: isolate; \}/);
  assert.match(css, /\.christmas-foreground \{ z-index: 2; \}/);
  assert.match(css, /body:has\(:modal, :popover-open\) :is\(\.christmas-scene, \.christmas-snow\) \{ display: none; \}/);
  assert.doesNotMatch(css, /:is\(form, button,/);
  assert.match(css, /\.page-transition \{\s*animation: none;\s*padding-bottom: calc\(var\(--winter-reserve\)/);
  assert.doesNotMatch(css, /height: calc\(100dvh - var\(--winter-reserve\)/);
  assert.doesNotMatch(css, /\.christmas-(?:snowman|nativity|lantern) \{[^}]*opacity:/);
});

test("desktop navigation leaves the animated scene visible and keeps it behind the menu", () => {
  assert.match(css, /\.app-shell:has\(#navigation-panel\[open\]:not\(:modal\)\) \{ isolation: auto; \}/);
  assert.match(css, /\.app-shell:has\(#navigation-panel\[open\]:not\(:modal\)\) > \.page-transition \{ isolation: isolate; \}/);
  assert.doesNotMatch(css, /#navigation-panel\[open\][^{}]*\{[^}]*display:\s*none/);
  assert.match(css, /select:focus:not\(#navigation-panel \*\)\) :is\(\.christmas-scene, \.christmas-snow\) \{ display: none; \}/);
});

test("mobile art uses a stable bottom layer without per-scroll JavaScript", () => {
  assert.match(css, /top: auto; bottom: 0; height: calc\(var\(--landscape-height\) \+ env\(safe-area-inset-bottom\)\);/);
  assert.match(css, /transform: translateZ\(0\);/);
  assert.match(css, /--landscape-height: 40px/);
  assert.match(css, /--landscape-height: 56px/);
  assert.match(css, /--landscape-height: 68px/);
  assert.match(css, /--landscape-height: 32px/);
  assert.doesNotMatch(component, /visualViewport|requestAnimationFrame|addEventListener\("scroll"/);
});

test("the Seattle shoreline tiles but its harbor, windows and ferry are unique and aligned", () => {
  assert.match(css, /ridge\.png"\) repeat-x/);
  assert.match(css, /harbor\.png"\) no-repeat/);
  assert.equal(component.match(/className="christmas-village"/g)?.length, 1);
  assert.equal(component.match(/className="christmas-ferry"/g)?.length, 1);
  assert.match(css, /harbor-crossing 12s steps\(102, end\) -6s infinite alternate/);
  assert.match(css, /harbor-direction 24s steps\(1, end\) -6s infinite/);
  assert.match(css, /@keyframes harbor-direction\s*\{\s*0%, 100% \{ transform: scaleX\(1\)/);
  assert.match(css, /\.christmas-scene\[data-paused="true"\] \*::after \{ animation-play-state: paused !important/);
  let bytes = 0;
  for (const [name, width, height] of [
    ["ridge", 390, 30], ["grove", 54, 30], ["harbor", 260, 30],
    ["windows-0", 260, 30], ["windows-1", 260, 30], ["ferry", 37, 12],
  ]) {
    const png = readFileSync(new URL("../public/seasonal/christmas/" + name + ".png", import.meta.url));
    assert.ok(css.includes("/seasonal/christmas/" + name + ".png"));
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height], name);
    bytes += png.length;
  }
  assert.ok(bytes < 8192, "Harbor sprite budget: " + bytes);
});

test("snow keeps its travel times at 30 updates per second without retiming the lights", () => {
  assert.ok(component.includes('"--snow-seconds": 20 + index % 15'));
  assert.ok(css.includes("animation: pixel-snowfall calc(var(--snow-seconds) * 1s) var(--snow-delay)"));
  assert.ok(css.includes("steps(calc(var(--snow-seconds) * 30), end) infinite"));
  assert.match(css, /christmas-lights 6s steps\(5, end\) infinite/);
  assert.match(css, /christmas-star 6s steps\(3, end\) infinite/);
  assert.match(css, /christmas-lantern 5s steps\(3, end\) infinite/);
});

test("pixel assets are small local transparent SVGs without external references or scripts", () => {
  const dir = new URL("../public/seasonal/christmas/", import.meta.url);
  const files = readdirSync(dir).filter(file => file.endsWith(".svg"));
  assert.equal(files.length, 9);
  let bytes = 0;
  for (const file of files) {
    const path = new URL(file, dir);
    const source = readFileSync(path, "utf8");
    bytes += statSync(path).size;
    assert.match(source, /shape-rendering="crispEdges"/);
    assert.match(source, /viewBox="/);
    assert.doesNotMatch(source, /<script|<foreignObject|<image|href=|onload=/);
  }
  assert.ok(bytes < 25000, `SVG budget: ${bytes} bytes`);
});

test("daylight waterfront fits the night scene's tracks and uses only local pixel shapes", () => {
  let bytes = 0;
  for (const [layer, asset, width] of [["mountains","ridge",390], ["village","harbor",260], ["trees","grove",54]]) {
    const path = "/seasonal/christmas/day/" + asset + ".svg";
    const rule = css.split(':root[data-theme="light"] .christmas-' + layer + ' {')[1]?.split("}")[0];
    assert.ok(rule?.includes(path));
    const svg = readFileSync(new URL("../public" + path, import.meta.url), "utf8");
    assert.ok(svg.includes('viewBox="0 0 ' + width + ' 30"'));
    assert.match(svg, /shape-rendering="crispEdges"/);
    assert.doesNotMatch(svg, /<script|<foreignObject|<image|href=|onload=/);
    bytes += Buffer.byteLength(svg);
  }
  assert.ok(bytes < 12288, "Daylight sprite budget: " + bytes);
});

test("warm theme text and interactive boundaries retain accessible contrast across seasons", () => {
  const luminance = hex => {
    const rgb = hex.match(/\w\w/g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const palette = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const blocks = palette.slice(0, palette.indexOf("\n* {")).split(':root[data-theme="dark"]');
  const winter = [...css.split(".christmas-scene")[0].matchAll(/:root(?:\[data-theme="dark"\])?\[data-season="christmas"\]\s*\{([^}]*)\}/g)];
  assert.equal(winter.length, 2);
  for (const [, block] of winter) assert.doesNotMatch(block, /--(?:bg|surface|ink|accent|control-border):/);
  for (const [index, block] of blocks.entries()) {
    const tokens = Object.fromEntries([...block.split("}")[0].matchAll(/--([\w-]+):\s*#([0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
    assert.equal(tokens.accent, index === 0 ? "765423" : "d9bb83");
    if (index === 0) assert.equal(tokens["logo-ink"], "866332");
    tokens["action-ink"] = index === 0 ? "ffffff" : tokens.bg;
    const pairs = [["ink", "surface"], ["muted", "surface"], ["ink", "bg"], ["muted", "bg"],
      ["accent-dark", "soft-strong"], ["accent", "bg"], ["accent", "surface"],
      ["accent-3", "positive-surface"], ["action-ink", "accent"]];
    for (const bg of ["bg", "surface", "surface-strong", "soft-strong"]) {
      pairs.push(["secondary-ink", bg], ["muted", bg], ["accent", bg]);
    }
    for (const [fg, bg] of pairs) {
      const values = [luminance(tokens[fg]), luminance(tokens[bg])].sort((a, b) => b - a);
      assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, `${fg} on ${bg}`);
    }
    for (const bg of ["bg", "surface", "surface-strong"]) {
      const values = [luminance(tokens["line-strong"]), luminance(tokens[bg])].sort((a, b) => b - a);
      assert.ok((values[0] + .05) / (values[1] + .05) >= 3, `control border on ${bg}`);
    }
  }
});
