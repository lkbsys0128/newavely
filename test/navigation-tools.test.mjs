import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("account tools sit beside the brand above the independent menu row", () => {
  const layout = read("../src/app/layout.tsx");
  assert.ok(layout.indexOf('className="brand-header"') < layout.indexOf("<NavigationTools"));
  assert.ok(layout.indexOf("<NavigationTools") < layout.indexOf('className="sidebar-menu"'));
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
  assert.match(css, /\.brand-header \{ display: flex; align-items: center; justify-content: space-between;/);
  assert.match(css, /sidebar-menu \{ display: flex; flex-direction: column;[^}]*width: 100%;/);
  assert.match(css, /content: attr\(data-tooltip\)/);
  const seasonal = read("../src/components/seasonal-theme.tsx");
  assert.match(seasonal, /select aria-label=\{t\("seasonal"\)\}/);
  for (const value of ["auto", "on", "off"]) assert.ok(seasonal.includes(`option value="${value}"`));
});
