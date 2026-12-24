import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("editorial preview is development-only and uses sample data", () => {
  const source = readFileSync(new URL("../src/app/design-preview/page.tsx", import.meta.url), "utf8");
  assert.match(source, /process.env.NODE_ENV !== "development"\) notFound\(\)/);
  assert.match(source, /sampleGroups, sampleMembers/);
  assert.doesNotMatch(source, /getAppPageData|service-role|createClient/);
});

test("editorial styling is scoped and constrains mobile grid width", () => {
  const css = readFileSync(new URL("../src/app/editorial.css", import.meta.url), "utf8");
  assert.match(css, /editorial-dashboard \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /:root\[data-theme="dark"\] \.editorial-dashboard/);
  assert.match(css, /@media \(max-width: 700px\)/);
  const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /getVisibleNavItems\(navRole, access, spaceEnabled\)/);
});

test("all pages share typography weights and autumn color tokens", () => {
  const theme = readFileSync(new URL("../src/app/autumn-theme.css", import.meta.url), "utf8");
  assert.match(theme, /--font-weight-ui: 650/);
  assert.match(theme, /button, input, select, textarea \{ font-family: inherit/);
  assert.match(theme, /:root\[data-theme="dark"\]/);
  for (const file of ["globals.css", "editorial.css"]) {
    const css = readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(css, /font-weight: (?:700|750|800|850|900|950);/);
    assert.match(css, /font-weight: var\(--font-weight-ui\)/);
  }
  const chart = readFileSync(new URL("../src/components/attendance-line-chart.tsx", import.meta.url), "utf8");
  assert.match(chart, /var\(--chart-total\)/);
  assert.match(chart, /var\(--chart-youth\)/);
});

test("landing and prayer readers reserve the page logo for navigation and the opened name badge", () => {
  for (const file of ["components/navigation-tools.tsx", "components/auth-panel.tsx", "components/prayer-meeting-page.tsx", "components/prayer-program.tsx"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    if (file === "components/navigation-tools.tsx") assert.match(source, /<BrandLink[^>]*>\s*<span className="newave-logo" aria-hidden="true" \/>\s*<\/BrandLink>/);
    else {
      const reader = file === "components/prayer-program.tsx"
        ? source.replace(/<dialog\b[^>]*className="prayer-profile-card"[\s\S]*?<\/dialog>/, "")
        : source;
      assert.doesNotMatch(reader, /newave-logo|newave-icon\.png/, `${file} should not duplicate the shared navigation logo`);
    }
    if (file === "components/auth-panel.tsx") assert.match(source, /<h1>Newave<\/h1>/);
  }
});

test("selection controls share interaction tokens without recoloring semantic status badges", () => {
  const css = readFileSync(new URL("../src/app/autumn-theme.css", import.meta.url), "utf8");
  const interactions = css.slice(css.indexOf("/* Navigation, selections"));
  for (const token of ["hover", "selected", "ink", "border", "solid"]) {
    assert.match(css, new RegExp(`--interaction-${token}:`));
    assert.match(interactions, new RegExp(`var\\(--interaction-${token}\\)`));
  }
  for (const selector of [".segment.active", ".attendance-group-chip.active", ".new-family-stage-chip.is-active", '.nav-list a[aria-current="page"]']) {
    assert.ok(interactions.includes(selector));
  }
  const editorCss = readFileSync(new URL("../src/app/editor-design.css", import.meta.url), "utf8");
  assert.match(editorCss, /\.section-nav a\[aria-current="location"\] \{ color: var\(--interaction-ink\); border-bottom-color: var\(--accent\); \}/);
  assert.doesNotMatch(interactions, /\.status-pill|\.snapshot-status-button|\.leader-extra-toggle/);
  assert.match(interactions, /:hover:not\(:disabled\)/);
});

test("navigation and filter selections expose accessible state", () => {
  const nav = readFileSync(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8");
  assert.match(nav, /aria-current=\{activeHref === item.href \? "location"/);
  assert.match(nav, /addEventListener\("hashchange", updateHash\)/);
  assert.match(nav, /removeEventListener\("hashchange", updateHash\)/);
  const ui = readFileSync(new URL("../src/components/dashboard.tsx", import.meta.url), "utf8");
  for (const condition of ['statusFilter === "all"', "statusFilter === status", "attendanceFilter === filter"]) {
    assert.ok(ui.includes(`aria-pressed={${condition}}`));
  }
  assert.match(ui, /<label>\{t\("atGroupFilter"\)\}\s*<select value=\{attendanceGroupId\}/);
});

test("design uses the shared warm accent on the original Newave silhouette", () => {
  const css = readFileSync(new URL("../src/app/autumn-theme.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /--palette-|--(?:bg|surface|ink|accent|season-accent):/);
  assert.match(css, /--interaction-selected: var\(--soft-strong\)/);
  assert.match(css, /--interaction-ink: var\(--accent-dark\)/);
  const globals = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(globals, /\.newave-logo\s*\{[^}]*--logo-image: url\("\/newave-icon\.png"\)/);
  assert.match(globals, /\.newave-logo\s*\{[^}]*background: var\(--logo-ink, var\(--accent\)\);[^}]*mask: var\(--logo-image\) center \/ contain no-repeat/);
  assert.match(globals, /--bg: #faf9f6/);
  assert.match(globals, /--bg: #14161a/);
});
