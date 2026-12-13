import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("public home prioritizes bulletin and links without a prayer shortcut", () => {
  const home = read("../src/components/auth-panel.tsx");
  assert.match(home, /href="\/bulletin"/);
  assert.match(home, /href="\/links"/);
  assert.ok(home.indexOf('className="newave-landing-account"') < home.indexOf("{edition}"));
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
  assert.match(css, /\.brand-header \{ display: grid; grid-template-columns: 44px minmax\(0, 1fr\) 44px/);
  assert.match(css, /sidebar-menu > \.navigation-tools \{ width: 100%; justify-content: flex-start/);
});

test("home keyphrase is localized and keeps resources directly below it", () => {
  const home = read("../src/components/auth-panel.tsx");
  assert.match(home, /<h2 lang="en"><span>\{t\("homeMottoLead"\)\}/);
  assert.match(home, /t\("homeMottoRevival"\)/);
  assert.match(home, /t\("homeMottoMeaning"\)/);
  assert.ok(home.indexOf('className="community-keyphrase"') < home.indexOf('className="community-home-links"'));
  const messages = read("../src/lib/i18n.ts");
  assert.match(messages, /MAKE WAVES/);
  assert.match(messages, /RISE TO REVIVAL/);
  assert.match(messages, /파도를 만들고, 부흥으로 나아가는 공동체/);
  assert.match(home, /src="\/seasonal\/christmas\/star.svg"/);
  assert.match(home, /t\("homeChristmas"\)/);
  assert.doesNotMatch(home, /newave-ocean/);
  assert.match(read("../src/app/editorial.css"), /:root\[data-season="christmas"\] \.newave-christmas-greeting/);
  assert.doesNotMatch(home, /t\("homeWelcome"\)|t\("homeAccountDetail"\)/);
});

test("prayer page has no duplicate sign-in action", () => {
  assert.doesNotMatch(read("../src/components/prayer-meeting-page.tsx"), /t\("signIn"\)/);
  assert.match(read("../src/components/navigation-tools.tsx"), /t\("signIn"\)/);
});

test("member-space landing places guest sign-in before the public links", () => {
  const cover = read("../src/components/member-space/navigation.tsx").split("export function Cover")[1];
  assert.match(cover, /if \(viewer === "guest"\)/);
  assert.ok(cover.indexOf('<Login viewer="guest" path="/" />') < cover.indexOf("<WeeklyEditionLink"));
  assert.ok(cover.indexOf("<WeeklyEditionLink") < cover.indexOf('className="mx-guest-shortcuts"'));
  const guest = cover.slice(0, cover.indexOf("const stamp"));
  assert.doesNotMatch(guest, /<footer>|THE WEEKLY WAVE|mxGroup/);
});
