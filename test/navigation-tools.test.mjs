import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const { getVisibleNavItems, groupNavItems, getActiveNavHref } = loadTsModule("../src/lib/navigation.ts");
const { individualKeys } = loadTsModule("../src/lib/permission-center.ts");
const tools = read("../src/components/navigation-tools.tsx");
const menu = read("../src/app/mobile-menu.css");

const publicPages = ["/prayer", "/bulletin", "/links", "/guide"];
const operationsOverview = "/operations/overview";
const memberPages = ["/", "/profile", "/calendar", ...publicPages, "/feedback", "/permissions"];
const staffPages = ["/", operationsOverview, "/profile", "/members", "/groups", "/attendance", "/calendar", ...publicPages, "/feedback", "/permissions"];
const allPages = ["/", operationsOverview, "/profile", "/members", "/new-family", "/groups", "/attendance", "/calendar", "/prayer", "/bulletin", "/worship", "/sermons", "/links", "/guide", "/feedback", "/permissions", "/audit"];
const ministry = ["ministryLead", "sermons", "calendar"];
const sectionOrder = ["worship", "community", "personal", "operations", "resources"];
const routes = items => Array.from(items, item => item.href);

const sorted = values => Array.from(values).sort();
for (const [scenario, role, grants, expected] of [
  ["guest", null, [], publicPages],
  ["pending even with stale grants", null, individualKeys, publicPages],
  ["ordinary member", "member", [], memberPages],
  ["ministry grants only", "member", ministry, [...memberPages, "/worship", "/sermons"]],
  ["small-group leader", "staff", [], staffPages],
  ["administrator", "admin", [], allPages],
  ["ministry and small-group leader", "staff", ministry, [...staffPages, "/worship", "/sermons"]],
  ["administrator with group attendance grants", "admin", ["attendanceCheck", "attendanceManage"], allPages],
  ["all privileges", "owner", individualKeys, allPages],
  ["ordinary member with overlapping delegations", "member", individualKeys, [...memberPages, "/worship", "/sermons", "/attendance", "/new-family"]],
  ["welcome team", "welcome", [], [...memberPages, operationsOverview, "/attendance", "/new-family"]],
  ["deputy leader", "assistant", [], [...memberPages, operationsOverview, "/attendance"]],
  ["community leader", "leader", [], [...staffPages, "/worship"]],
]) {
  test(`purpose groups preserve navigation for ${scenario}`, () => {
    const visible = getVisibleNavItems(role, grants);
    assert.deepEqual(sorted(routes(visible)), sorted(expected));
    const groups = groupNavItems([...visible, ...visible]);
    const flattened = routes(groups.flatMap(group => group.items));
    assert.deepEqual(sorted(flattened), sorted(expected));
    assert.deepEqual(Array.from(groups, group => group.id), sectionOrder.filter(section => visible.some(item => item.section === section)));
    for (const group of groups) {
      assert.ok(group.items.length > 0);
      assert.deepEqual(routes(group.items), routes(visible.filter(item => item.section === group.id)));
    }
  });
}

test("feature-flagged destinations retain existing guest entry and registered views", () => {
  const enabled = ["/community", "/space"];
  assert.deepEqual(routes(getVisibleNavItems(null, [], true)), [...publicPages, ...enabled]);
  assert.deepEqual(routes(getVisibleNavItems("member", [], true)), [...memberPages, ...enabled]);
  assert.deepEqual(routes(getVisibleNavItems("owner")), allPages);
  assert.deepEqual(Array.from(groupNavItems(getVisibleNavItems(null)), group => group.id), ["worship", "resources"]);
});

test("active link uses the longest visible ancestor and matches real path boundaries", () => {
  const visible = getVisibleNavItems("owner", [], true);
  assert.equal(getActiveNavHref("/", visible), "/");
  assert.equal(getActiveNavHref(operationsOverview, visible), operationsOverview);
  assert.equal(getActiveNavHref(operationsOverview, getVisibleNavItems("member")), "");
  assert.equal(getActiveNavHref("/members/sample", visible), "/members");
  assert.equal(getActiveNavHref("/worship/preview", visible), "/worship");
  assert.equal(getActiveNavHref("/bulletin/sermon/2026-12-06", visible), "/bulletin");
  assert.equal(getActiveNavHref("/space/notes", visible), "/space");
  assert.equal(getActiveNavHref("/space/notes", [...visible, { href: "/space/notes", section: "personal", label: "Notes" }]), "/space/notes");
  assert.equal(getActiveNavHref("/memberships", visible), "");
  assert.equal(getActiveNavHref("/members/sample", getVisibleNavItems(null)), "");
});

test("both menu modes display the same purpose groups above fixed preferences", () => {
  assert.match(tools, /panel\.showModal\(\)/);
  assert.match(tools, /panel\.show\(\)/);
  assert.match(tools, /aria-controls="navigation-panel"/);
  assert.match(tools, /aria-haspopup="dialog"/);
  assert.match(tools, /<dialog ref=\{dialog\} className="sidebar-menu" id="navigation-panel"/);
  assert.match(tools, /<header className="nav-overlay-header"/);
  assert.match(tools, /<MobileAwareNav items=\{visibleItems\} onNavigate=\{closeMenu\} \/>\s*<NavigationTools/);
  assert.match(tools, /if \(event !== "SIGNED_OUT"\) return;[\s\S]*?setSessionEnded\(true\);[\s\S]*?closeMenu\(\)/);
  assert.match(menu, /#navigation-panel:modal \{[^}]*position: fixed;[^}]*height: 100vh;\s*height: 100dvh;/);
  assert.match(menu, /#navigation-panel\[open\]:not\(:modal\) \{[^}]*position: absolute;[^}]*width: min\(592px,[^}]*height: min\(var\(--menu-panel-height, 300px\), calc\(100dvh/);
  assert.match(menu, /#navigation-panel\[open\] \{[^}]*overflow: hidden;/);
  assert.match(menu, /#navigation-panel\[open\]:not\(:modal\) \.nav-list \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(menu, /#navigation-panel:modal \.nav-worship-shortcuts a \{[^}]*justify-items: center;/);
  assert.match(menu, /#navigation-panel\[open\] \.nav-list \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*overscroll-behavior-y: contain;/);
  assert.match(menu, /safe-area-inset-top/);
  assert.match(menu, /safe-area-inset-bottom/);
  assert.match(read("../src/app/christmas-theme.css"), /body:has\(:modal, :popover-open\) :is\(\.christmas-scene, \.christmas-snow\) \{ display: none; \}/);
  const nav = read("../src/components/mobile-aware-nav.tsx");
  assert.match(nav, /onNavigate=\{onNavigate\}/);
  assert.match(nav, /tabIndex=\{0\}/);
  assert.match(nav, /\{groupNavItems\(items\)\.map\(section => \(/);
  assert.doesNotMatch(nav, /\bmobile\b/);
  assert.match(nav, /aria-current=\{activeHref === href && !\(href === "\/worship" && inTeam\) \? "page" : undefined\}/);
  assert.match(nav, /section\.items\.some\(item => item\.href === "\/worship"\)/);
  assert.match(nav, /worshipHref\(\{ team \}, worshipDay\)/);
});

test("menu keeps the current account and preference controls", () => {
  for (const tag of ["LanguageToggle", "ThemeToggle", "PersonalSeasonalControl", "SeasonalThemeControl"]) {
    assert.match(tools, new RegExp(`<${tag} compact`));
  }
  assert.match(tools, /canManageSeasonal && <SeasonalThemeControl/);
  assert.match(tools, /signedIn \? <SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(tools, /href="\/#sign-in"/);
  assert.match(tools, /<Link className="nav-tool nav-tool-guide" href="\/guide"[\s\S]*?aria-label=\{t\("firstVisitGuide"\)\}[\s\S]*?<CircleHelp[\s\S]*?<\/Link>\s*\{signedIn \?/);
  assert.match(tools, /aria-pressed=\{textSize === size\}/);
  assert.match(tools, /document\.documentElement\.dataset\.textSize = size/);
  assert.match(menu, /min-width: 44px;\s*min-height: 44px;/);
  const { parseTextSize } = loadTsModule("../src/lib/text-size.ts");
  assert.equal(parseTextSize("small"), "small");
  assert.equal(parseTextSize("large"), "large");
  for (const value of [undefined, "default", "2rem", "Large"]) assert.equal(parseTextSize(value), "default");
  const layout = read("../src/app/layout.tsx");
  assert.match(layout, /parseTextSize\(cookieStore.get\(textSizeCookie\)\?\.value\)/);
  assert.match(layout, /data-text-size=\{textSize\}/);
  assert.match(layout, /initialTextSize=\{textSize\}/);
});

test("preferences reopen collapsed and expand above the fixed disclosure button", () => {
  assert.match(tools, /\[preferencesOpen, setPreferencesOpen\] = useState\(false\)/);
  assert.match(tools, /openedPath.current = pathname;\s*setPreferencesOpen\(false\)/);
  assert.match(tools, /className="nav-preferences-toggle"[^>]*aria-expanded=\{expanded\}[^>]*aria-controls="nav-preferences-controls"/);
  assert.match(tools, /id="nav-preferences-controls" hidden=\{!expanded\}/);
  assert.match(menu, /grid-template: "controls" auto "toggle" auto/);
  assert.match(menu, /\.nav-preferences-toggle \{[^}]*grid-area: toggle;[^}]*min-block-size: 56px/);
  assert.match(menu, /\.nav-preferences-controls\[hidden\] \{ display: none; \}/);
});
