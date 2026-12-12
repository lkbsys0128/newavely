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
