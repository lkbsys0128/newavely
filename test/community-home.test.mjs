import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("public home prioritizes bulletin and links without a prayer shortcut", () => {
  const home = read("../src/components/auth-panel.tsx");
  assert.match(home, /href="\/bulletin"/);
  assert.match(home, /href="\/links"/);
  assert.doesNotMatch(home, /href="\/prayer"|login-chips|공동체 관리/);
  assert.match(home, /useLanguage/);
  assert.match(home, /disabled=\{pending\}/);
  assert.match(home, /role="alert"/);
  assert.match(home, /provider: "google"/);
  assert.match(home, /window.location.origin\}\/auth\/callback/);
});

test("desktop navigation keeps icon columns and utility alignment stable", () => {
  const css = read("../src/app/editorial.css");
  assert.match(css, /grid-template-columns: 24px minmax\(0, 1fr\)/);
  assert.match(css, /\.brand-header \{ display: flex; align-items: center; justify-content: space-between/);
  assert.match(css, /sidebar-menu > \.navigation-tools \{ width: 100%; justify-content: flex-end/);
});

test("prayer page has no duplicate sign-in action", () => {
  assert.doesNotMatch(read("../src/components/prayer-meeting-page.tsx"), /t\("signIn"\)/);
  assert.match(read("../src/components/navigation-tools.tsx"), /t\("signIn"\)/);
});
