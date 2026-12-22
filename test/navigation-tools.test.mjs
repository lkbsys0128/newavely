import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("header centers the logo between menu and account while settings remain in the dropdown", () => {
  const layout = read("../src/app/layout.tsx");
  assert.ok(layout.indexOf('className="brand-header"') < layout.indexOf("<NavigationTools"));
  assert.ok(layout.indexOf("<MobileMenuButton") < layout.indexOf('className="sidebar-menu"'));
  assert.ok(layout.indexOf("<NavigationTools") > layout.indexOf('className="sidebar-menu"'));
  assert.ok(layout.indexOf("<NavigationTools") < layout.indexOf("<MobileAwareNav"));
  assert.doesNotMatch(layout, /className="auth-card"/);
  const tools = read("../src/components/navigation-tools.tsx");
  for (const tag of ["LanguageToggle", "ThemeToggle", "SeasonalThemeControl"]) assert.match(tools, new RegExp(`<${tag} compact`));
  const [settings, rest] = tools.split("export function NavigationAccount");
  const [account, header] = rest.split("export function MobileMenuButton");
  assert.doesNotMatch(settings, /<SignOutButton|<LogIn/);
  assert.match(account, /signedIn \? <SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(account, /<LogIn/);
  assert.doesNotMatch(header, /<SignOutButton|<LogIn/);
  assert.ok(layout.indexOf("<MobileMenuButton") < layout.indexOf("<BrandLink>"));
  assert.ok(layout.indexOf("<BrandLink>") < layout.indexOf("<NavigationAccount"));
  assert.match(layout, /<NavigationAccount signedIn=\{signedIn\} authEnabled=\{authEnabled\}/);
  assert.doesNotMatch(layout, /<strong>Newavely|<LocalizedText id="community"/);
  assert.match(layout, /className="newave-logo" aria-hidden="true"/);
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
  assert.match(tools, /event.target.closest\("\.sidebar"\)/);
  assert.match(tools, /removeEventListener\("pointerdown", closeOutside\)/);
  assert.match(nav, /id="primary-navigation"/);
  assert.match(nav, /control.dispatchEvent\(new Event\("change"\)\)/);
  assert.match(read("../src/app/editorial.css"), /sidebar-menu:has\(\.mobile-menu-control:not\(:checked\)\) \{ display: none;/);
});

test("compact tools keep accessible labels and stable touch dimensions", () => {
  const css = read("../src/app/editorial.css");
  assert.match(css, /flex: 0 0 44px; width: 44px; height: 44px/);
  assert.match(css, /nav-tool:focus-visible/);
  assert.match(css, /\.nav-preferences-heading \.navigation-tools \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\.brand-header \{ display: grid; grid-template-columns: 44px minmax\(0, 1fr\) 44px;/);
  assert.match(css, /sidebar-menu \{[^}]*position: absolute;[^}]*max-height: calc\(100dvh/);
  assert.match(css, /content: attr\(data-tooltip\)/);
  assert.doesNotMatch(css, /\.header-menu-tools \{ display: none;/);
  assert.match(css, /\.editorial-shell \{ display: block; \}/);
  const seasonal = read("../src/components/seasonal-theme.tsx");
  assert.match(seasonal, /select aria-label=\{t\("seasonalGlobal"\)\}/);
  assert.match(read("../src/components/navigation-tools.tsx"), /canManageSeasonal && <SeasonalThemeControl/);
  for (const value of ["on", "off"]) assert.ok(seasonal.includes(`option value="${value}"`));
  assert.doesNotMatch(seasonal, /option value="(?:auto|default)"/);
});

test("text size has three choices and restores its cookie on the initial render", () => {
  const { parseTextSize } = loadTsModule("../src/lib/text-size.ts");
  assert.equal(parseTextSize("small"), "small");
  assert.equal(parseTextSize("large"), "large");
  for (const value of [undefined, "default", "2rem", "Large"]) assert.equal(parseTextSize(value), "default");
  const layout = read("../src/app/layout.tsx");
  assert.match(layout, /parseTextSize\(cookieStore.get\(textSizeCookie\)\?\.value\)/);
  assert.match(layout, /data-text-size=\{textSize\}/);
  assert.match(layout, /<NavigationTools initialTextSize=\{textSize\}/);
  const tools = read("../src/components/navigation-tools.tsx");
  assert.match(tools, /aria-pressed=\{textSize === size\}/);
  assert.match(tools, /document\.documentElement\.dataset\.textSize = size/);
});

test("a long menu scrolls independently above the winter foreground", () => {
  const menu = read("../src/app/editorial.css");
  const winter = read("../src/app/christmas-theme.css");
  assert.match(menu, /sidebar-menu \{[^}]*max-height: calc\(100dvh[^}]*overflow-y: auto; overscroll-behavior-y: contain;/);
  assert.match(menu, /sidebar-menu \.nav-list \{[^}]*flex: 0 0 auto;/);
  assert.match(winter, /#navigation-panel > \.mobile-menu-control:checked[^\n]*\n\s*:is\(\.christmas-foreground, \.christmas-snow\) \{ display: none; \}/);
  assert.match(winter, /\[role="dialog"\]\[aria-modal="true"\]:not\(\.page-view\[hidden\] \*\)/);
});
