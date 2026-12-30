import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as loadMarkup } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("dark highlights follow the current menu and active tabs, not all links or controls", () => {
  const globals = read("src/app/globals.css");
  assert.match(globals, /--highlight-ink: var\(--accent\)/);
  const css = read("src/app/quiet-wave.css");
  assert.match(css, /:root\[data-theme="dark"\] \.nav-list a\[aria-current="page"\] \{[^}]*--interaction-ink: var\(--highlight-ink\)/);
  const tabs = css.match(/:root\[data-theme="dark"\] :is\(([^{}]+)\) \{[^}]*--interaction-ink: var\(--highlight-ink\)/)[1];
  for (const selector of [".web-bulletin-reader-nav", ".editor-section-nav", ".prayer-link-modes"]) {
    assert.ok(tabs.includes(`${selector} button[aria-pressed="true"]`));
  }
  assert.ok(tabs.includes('.section-nav a[aria-current="location"]'));
});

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

test("management views preserve browser history and translated selection controls", () => {
  const nav = read("src/components/page-views.tsx");
  assert.match(nav, /aria-pressed=\{active === id\}/);
  assert.match(nav, /window\.history\.pushState/);
  assert.match(nav, /aliases\?\.includes\(hash\)/);
  for (const event of ["hashchange", "popstate"]) {
    assert.ok(nav.includes(`addEventListener("${event}", sync)`));
    assert.ok(nav.includes(`removeEventListener("${event}", sync)`));
  }
  const dashboard = read("src/components/dashboard.tsx");
  const permissions = read("src/components/permission-center.tsx");
  assert.match(permissions, /<PageViews views=\{views\} defaultView=\{manager \? "request-center" : "my-access"\}/);
  assert.ok(((dashboard + permissions).match(/<PageViews\b/g) ?? []).length >= 7);
  assert.match(dashboard, /<select aria-label=\{t\("groupSectionSelect"\)\}[^\n]*value=\{selectedGroup.id\}/);
  assert.match(read("src/components/member-detail.tsx"), /<PageViews defaultView=\{showLinkRequest \? "account-link" : "basic-info"\}/);
});

test("page views show the configured first task and preserve inactive form fields", () => {
  const load = appModuleLoader({
    mocks: { "./language-provider": { useLanguage: () => ({ t: key => key, locale: "en" }) } },
  });
  const { PageViews, PageView } = load("src/components/page-views.tsx");
  const html = renderToStaticMarkup(createElement(PageViews, {
    defaultView: "roster",
    views: [{ id: "roster", label: "viewRoster" }, { id: "create", label: "viewAddMember" }],
  }, [
    createElement(PageView, { key: "roster", view: "roster" }, "Roster content"),
    createElement(PageView, { key: "create", view: "create" }, createElement("input", { name: "draft" })),
  ]));
  const $ = loadMarkup(html);
  const tabs = $("[data-section-tabs] button");
  assert.equal(tabs.filter('[aria-pressed="true"]').text(), "viewRoster");
  assert.equal(tabs.filter('[aria-pressed="false"]').text(), "viewAddMember");
  assert.equal(tabs.find("svg").length, 0);
  assert.equal(tabs.find("span").length, tabs.length);
  assert.match(html, /class="page-view">Roster content/);
  assert.match(html, /class="page-view" hidden=""><input name="draft"/);
});
