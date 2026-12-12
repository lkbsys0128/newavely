import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("reader tabs use a stable underline instead of a filled selected box", () => {
  const css = read("src/app/globals.css");
  const base = css.match(/\.web-bulletin-reader-nav button \{([^}]+)\}/)[1];
  const selected = css.match(/\.web-bulletin-reader-nav button\[aria-pressed="true"\] \{([^}]+)\}/)[1];
  assert.match(base, /border-bottom: 2px solid transparent/);
  assert.match(base, /font-weight: var\(--font-weight-ui\)/);
  assert.match(selected, /border-bottom-color: var\(--accent\)/);
  assert.doesNotMatch(selected, /background:|font-weight:/);
  assert.match(css, /hover: hover\) and \(pointer: fine/);
});

test("reader and editor tab highlights do not ripple or move on press", () => {
  const css = read("src/app/editor-design.css");
  assert.match(css, /:is\(\.web-bulletin-reader-nav, \.editor-section-nav\) button::after \{ content: none; \}/);
  assert.match(css, /button:not\(:disabled\):is\(:hover, :active\)\s*\{\s*transform: none; filter: none;/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.editor-section-nav button:focus-visible/);
  assert.match(read("src/app/globals.css"), /\.web-bulletin-reader-nav button:focus-visible/);
  assert.match(read("src/components/editor-section-nav.tsx"), /aria-pressed=\{value === section.id\}/);
  assert.match(read("src/components/web-bulletin.tsx"), /aria-pressed=\{current === sectionTitle\}/);
});

test("shared section links cannot inherit filled filter selection styles", () => {
  const theme = read("src/app/autumn-theme.css");
  for (const rule of theme.split("}")) {
    if (rule.includes(".section-nav a") && !rule.includes(".ui-emoji")) {
      assert.doesNotMatch(rule, /background:|border-color:|box-shadow:/);
    }
  }
  const css = read("src/app/editor-design.css");
  const base = css.match(/:root \.main-content \.section-nav a \{([^}]+)\}/)[1];
  assert.match(base, /border-bottom: 2px solid transparent/);
  assert.match(base, /background: transparent/);
  assert.match(base, /box-shadow: none/);
  assert.match(css, /\.section-nav a:is\(:hover, :focus-visible, :active\) \{ background: transparent; box-shadow: none; transform: none; \}/);
  assert.match(css, /\.section-nav a:focus-visible \{ outline: 2px solid var\(--accent\); outline-offset: -3px; \}/);
});

test("management jump links retain hash semantics and group tabs select a single view", () => {
  const nav = read("src/components/section-nav.tsx");
  assert.match(nav, /href=\{item.href\}/);
  assert.match(nav, /aria-current=\{activeHref === item.href \? "location"/);
  assert.match(nav, /addEventListener\("hashchange", updateHash\)/);
  const dashboard = read("src/components/dashboard.tsx");
  assert.ok((dashboard.match(/<SectionNav\b/g) ?? []).length >= 8);
  assert.match(dashboard, /className="web-bulletin-reader-nav group-section-nav"/);
  assert.match(dashboard, /aria-controls=\{id\} aria-pressed=\{activeSection === id\}/);
  assert.match(read("src/components/member-detail.tsx"), /<SectionNav items=\{sectionItems\}/);
});
