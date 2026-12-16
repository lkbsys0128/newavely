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

test("guest home places the public bulletin above navigation and Google sign-in", () => {
  const cover = read("../src/components/member-space/navigation.tsx").split("export function GuestCover")[1];
  assert.match(cover, /<Login viewer="guest" path="\/" \/>/);
  assert.match(cover, /\{edition\}\s*<div className="mx-guest-access">\s*<nav className="mx-guest-shortcuts"[\s\S]*?<\/nav>\s*<Login viewer="guest"/);
  const styles = read("../src/app/member-space.css");
  assert.match(styles, /\.mx-guest-access \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.16fr\)/);
  assert.doesNotMatch(cover, /<footer>|THE WEEKLY WAVE|mxGroup/);
});

test("guest sign-in identifies Google on both home layouts without changing other login prompts", () => {
  const login = read("../src/components/member-space/common.tsx");
  assert.match(login, /path === "\/" \? "google-button" : "mx-primary"/);
  assert.match(login, /aria-busy=\{busy\}/);
  assert.match(login, /provider: "google"/);
  assert.match(read("../src/components/auth-panel.tsx"), /className="google-button"/);
  assert.match(read("../src/app/quiet-wave.css"), /\.google-button::before[^}]*url\("\/google-g\.png"\)/);
  assert.ok(readFileSync(new URL("../public/google-g.png", import.meta.url)).length > 0);
});

test("home reserves the landing for guests and keeps check-in and role dashboards for registered users", () => {
  const page = read("../src/app/page.tsx");
  const [entry, ready] = page.split("{(readyData) =>");
  assert.match(entry, /authPanel=\{<GuestCover edition=\{edition\}/);
  assert.match(entry, /<PublicWeeklyEdition \/>/);
  assert.match(entry, /typeof viewer === "object" \? <OpenCheckIns actor=\{viewer\} \/> : null/);
  assert.doesNotMatch(ready, /edition|WeeklyEdition|GuestLanding|GuestCover|AuthPanel/);
  assert.match(ready, /spaceEnabled && .*<DashboardAttendance/);
  assert.match(ready, /readyData.user.role === "member"[\s\S]*<MemberDashboardNotes[\s\S]*: \([\s\S]*<DashboardOverview/);
  const nav = read("../src/components/member-space/navigation.tsx");
  assert.match(nav, /\["\/", "mxHome", House\]/);
  assert.match(nav, /s.eligible && s.state === "open" && !s.confirmed/);
});


test("Sunday worship opens inline in My community instead of linking from home", () => {
  const shortcuts = read("../src/components/member-space/navigation.tsx").split("export function OpenCheckIns")[1].split("const guestShortcuts")[0];
  assert.doesNotMatch(shortcuts, /kind=worship|mxCheckWorship/);
  const page = read("../src/components/member-space/pages.tsx");
  assert.match(page, /initialWorshipOpen=\{kind === "worship"\}/);
  assert.match(page, /<SundayWorship actor=\{actor\} initiallyExpanded=\{initialWorshipOpen\} \/>/);
  const worship = read("../src/components/member-space/gatherings.tsx").split("export function SundayWorship")[1].split("export function Gatherings")[0];
  assert.match(worship, /<button\s+className="mx-row mx-worship-toggle"[\s\S]*?aria-controls=\{panelId\}/);
  assert.match(worship, /id=\{panelId\}[^>]*hidden=\{!expanded\}>\s*\{expanded && content\}/);
  assert.match(worship, /const confirmed = state === "confirmed"/);
  assert.match(worship, /\{confirmed \? \(\s*<CircleCheck className="mx-worship-check"/);
  assert.match(worship, /role="status">\{confirmed && t\("mxWorshipConfirmed"\)\}/);
});
