import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("menu button sits beside brand and account tools lead the dropdown", () => {
  const layout = read("../src/app/layout.tsx");
  assert.ok(layout.indexOf('className="brand-header"') < layout.indexOf("<NavigationTools"));
  assert.ok(layout.indexOf("<MobileMenuButton") < layout.indexOf('className="sidebar-menu"'));
  assert.ok(layout.indexOf("<NavigationTools") > layout.indexOf('className="sidebar-menu"'));
  assert.ok(layout.indexOf("<NavigationTools") < layout.indexOf("<MobileAwareNav"));
  assert.doesNotMatch(layout, /className="auth-card"/);
  const tools = read("../src/components/navigation-tools.tsx");
  for (const tag of ["LanguageToggle", "ThemeToggle", "SeasonalThemeControl"]) assert.match(tools, new RegExp(`<${tag} compact`));
  const [settings, header] = tools.split("export function MobileMenuButton");
  assert.match(settings, /className="desktop-account-tool"/);
  assert.match(settings, /<SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(layout, /<NavigationTools signedIn=\{signedIn\} authEnabled=\{authEnabled\}/);
  assert.match(header, /signedIn \? <SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(header, /<LogIn/);
  assert.ok(header.indexOf('id="header-menu-button"') < header.indexOf("<SignOutButton"));
  assert.match(layout, /<MobileMenuButton signedIn=\{signedIn\} authEnabled=\{authEnabled\}/);
  assert.match(tools, /aria-label=\{t\("signIn"\)\}/);
});

test("header menu exposes expanded state and closes on navigation or Escape", () => {
  const tools = read("../src/components/navigation-tools.tsx");
  const nav = read("../src/components/mobile-aware-nav.tsx");
  assert.match(tools, /aria-expanded=\{menuOpen\}/);
  assert.match(tools, /aria-controls="navigation-panel"/);
  assert.match(read("../src/app/layout.tsx"), /className="sidebar-menu" id="navigation-panel"/);
  assert.match(tools, /event.key !== "Escape"/);
  assert.match(tools, /removeEventListener\("change", sync\)/);
  assert.match(nav, /id="primary-navigation"/);
  assert.match(nav, /control.dispatchEvent\(new Event\("change"\)\)/);
  assert.match(read("../src/app/editorial.css"), /sidebar-menu:has\(\.mobile-menu-control:not\(:checked\)\) \{ display: none;/);
});

test("compact tools keep accessible labels and stable touch dimensions", () => {
  const css = read("../src/app/editorial.css");
  assert.match(css, /flex: 0 0 44px; width: 44px; height: 44px/);
  assert.match(css, /nav-tool:focus-visible/);
  assert.match(css, /sidebar-menu > \.navigation-tools \{ justify-content: flex-end; gap: 4px;/);
  assert.match(css, /\.brand-header \{ display: flex; align-items: center; justify-content: space-between;/);
  assert.match(css, /sidebar-menu \{ display: flex; flex-direction: column;[^}]*width: 100%;/);
  assert.match(css, /content: attr\(data-tooltip\)/);
  assert.match(css, /@media \(min-width: 761px\) \{\s*\.header-menu-tools \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 760px\) \{\s*\.desktop-account-tool \{ display: none; \}/);
  const seasonal = read("../src/components/seasonal-theme.tsx");
  assert.match(seasonal, /select aria-label=\{t\("seasonalGlobal"\)\}/);
  assert.match(read("../src/components/navigation-tools.tsx"), /canManageSeasonal && <SeasonalThemeControl/);
  for (const value of ["auto", "on", "off"]) assert.ok(seasonal.includes(`option value="${value}"`));
});
