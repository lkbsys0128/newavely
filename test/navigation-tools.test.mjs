import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("account tools share the menu header and remain above collapsible links", () => {
  const layout = read("../src/app/layout.tsx");
  assert.ok(layout.indexOf("<NavigationTools") > layout.indexOf('className="sidebar-menu"'));
  assert.ok(layout.indexOf("<NavigationTools") < layout.indexOf("<MobileAwareNav"));
  assert.doesNotMatch(layout, /className="auth-card"/);
  const tools = read("../src/components/navigation-tools.tsx");
  for (const tag of ["LanguageToggle", "ThemeToggle", "SeasonalThemeControl"]) assert.match(tools, new RegExp(`<${tag} compact`));
  assert.match(tools, /signedIn \? <SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(tools, /aria-label=\{t\("signIn"\)\}/);
});

test("compact tools keep accessible labels and stable touch dimensions", () => {
  const css = read("../src/app/editorial.css");
  assert.match(css, /flex: 0 0 44px; width: 44px; height: 44px/);
  assert.match(css, /nav-tool:focus-visible/);
  assert.match(css, /sidebar-menu > \.navigation-tools \{ grid-column: 2; grid-row: 1;/);
  assert.match(css, /sidebar-menu > \.mobile-menu-toggle \{ grid-column: 1; grid-row: 1;/);
  assert.match(css, /sidebar-menu > \.nav-list \{ grid-column: 1 \/ -1;/);
  assert.match(css, /content: attr\(data-tooltip\)/);
  const seasonal = read("../src/components/seasonal-theme.tsx");
  assert.match(seasonal, /select aria-label=\{t\("seasonal"\)\}/);
  for (const value of ["auto", "on", "off"]) assert.ok(seasonal.includes(`option value="${value}"`));
});
