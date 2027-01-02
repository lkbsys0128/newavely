import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const { getVisibleNavItems, groupNavItems, getActiveNavHref, getRoleNavGroups, getHomeShortcuts } = loadTsModule("../src/lib/navigation.ts");
const { individualKeys } = loadTsModule("../src/lib/permission-center.ts");
const tools = read("../src/components/navigation-tools.tsx");
const menu = read("../src/app/mobile-menu.css");

const publicPages = ["/bulletin", "/prayer", "/prayer-request", "/guide", "/links"];
const operationsOverview = "/operations/overview";
const memberPages = ["/", "/bulletin", "/prayer", "/calendar", "/profile", "/permissions", "/prayer-request", "/guide", "/links", "/feedback", "/praise"];
const staffPages = ["/", operationsOverview, "/profile", "/members", "/groups", "/attendance", "/calendar", ...publicPages, "/feedback", "/permissions", "/praise"];
const allPages = ["/", "/bulletin", "/prayer", "/calendar", "/worship", "/sermons", operationsOverview, "/attendance", "/groups", "/members",
  "/new-family", "/profile", "/permissions", "/audit", "/prayer-request", "/guide", "/links", "/feedback", "/praise"];
const ownerPages = [...allPages.slice(0, 6), "/pastoral", ...allPages.slice(6)];
const ministry = ["ministryLead", "sermons", "calendar"];
const sectionOrder = ["quick", "community", "ministry", "operations", "personal", "resources"];
const routes = items => Array.from(items, item => item.href);

const sorted = values => Array.from(values).sort();
for (const [scenario, role, grants, expected] of [
  ["guest", null, [], ["/", ...publicPages]],
  ["pending even with stale grants", null, individualKeys, ["/", ...publicPages]],
  ["ordinary member", "member", [], memberPages],
  ["ministry grants only", "member", ministry, [...memberPages, "/worship", "/sermons"]],
  ["small-group leader", "staff", [], staffPages],
  ["administrator", "admin", [], allPages],
  ["ministry and small-group leader", "staff", ministry, [...staffPages, "/worship", "/sermons"]],
  ["administrator with group attendance grants", "admin", ["attendanceCheck", "attendanceManage"], allPages],
  ["owner without a pastoral grant", "owner", [], ownerPages],
  ["all privileges", "owner", individualKeys, ownerPages],
  ["ordinary member with overlapping delegations", "member", individualKeys, [...memberPages, "/worship", "/sermons", "/attendance", "/new-family", "/pastoral"]],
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
  assert.deepEqual(routes(getVisibleNavItems(null, [], true)), ["/", ...publicPages, ...enabled]);
  assert.deepEqual(routes(getVisibleNavItems("member", [], true)), [...memberPages.slice(0,-1), ...enabled, "/praise"]);
  assert.deepEqual(routes(getVisibleNavItems("owner")), ownerPages);
  assert.deepEqual(Array.from(groupNavItems(getVisibleNavItems(null)), group => group.id), ["quick", "resources"]);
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
  assert.equal(getActiveNavHref("/prayer-request", getVisibleNavItems(null)), "/prayer-request");
  assert.equal(getActiveNavHref("/space/notes", [...visible, { href: "/space/notes", section: "personal", label: "Notes" }]), "/space/notes");
  assert.equal(getActiveNavHref("/memberships", visible), "");
  assert.equal(getActiveNavHref("/members/sample", getVisibleNavItems(null)), "");
});

test("both menu modes display the same purpose groups above fixed preferences", () => {
  assert.match(tools, /data-mode=\{mode\}/);
  assert.doesNotMatch(tools, /matches\(":modal"\)/);
  assert.match(tools, /panel\.showModal\(\)/);
  assert.match(tools, /panel\.show\(\)/);
  assert.match(tools, /aria-controls="navigation-panel"/);
  assert.match(tools, /aria-haspopup="dialog"/);
  assert.match(tools, /<dialog ref=\{dialog\} className="sidebar-menu" id="navigation-panel"/);
  assert.match(tools, /<header className="nav-overlay-header"/);
  assert.match(tools, /<MobileAwareNav items=\{visibleItems\} onNavigate=\{navigateFromMenu\} role=\{accountSignedIn \? role : null\} \/>\s*<NavigationTools/);
  assert.match(tools, /if \(event !== "SIGNED_OUT"\) return;[\s\S]*?setSessionEnded\(true\);[\s\S]*?closeMenu\(\)/);
  assert.match(menu, /#navigation-panel\[open\]\[data-mode="mobile"\] \{[^}]*position: fixed;[^}]*height: 100vh;\s*height: 100dvh;/);
  assert.match(menu, /#navigation-panel\[open\]\[data-mode="desktop"\] \{[^}]*position: absolute;[^}]*width: min\(360px,[^}]*height: auto;[^}]*max-height: calc\(100dvh - 80px - env\(safe-area-inset-bottom\)\)/);
  assert.doesNotMatch(menu, /--menu-panel-height/);
  assert.match(menu, /#navigation-panel\[open\] \{[^}]*overflow: hidden;/);
  assert.doesNotMatch(menu, /#navigation-panel\[open\]\[data-mode="desktop"\] \.nav-list \{[^}]*grid-template-columns:/);
  assert.match(menu, /\.nav-quick-links \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(menu, /#navigation-panel\[open\]\[data-mode="mobile"\] \.nav-quick-links \{[^}]*grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 44px\), 1fr\)\)/);
  assert.match(menu, /#navigation-panel\[open\] \.nav-list \{[^}]*display: block;[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*overscroll-behavior-y: contain;/);
  assert.match(menu, /safe-area-inset-top/);
  assert.match(menu, /safe-area-inset-bottom/);
  assert.match(read("../src/app/christmas-theme.css"), /body:has\(:modal, :popover-open\) :is\(\.christmas-scene, \.christmas-snow\) \{ display: none; \}/);
  const nav = read("../src/components/mobile-aware-nav.tsx");
  assert.match(nav, /onNavigate=\{onNavigate\}/);
  assert.match(nav, /tabIndex=\{0\}/);
  assert.match(nav, /\{sections\.map\(section => /);
  assert.doesNotMatch(nav, /\bmobile\b/);
});

test("home is first and ministry links and weekly disclosure follow current access", () => {
  let pathname = "/";
  let search = "date=2027-01-03";
  const { MobileAwareNav } = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(search) },
  } })("src/components/mobile-aware-nav.tsx");
  const menuFor = (role, access = [], teams = [], duties = [], shared = false) => load(renderToStaticMarkup(createElement(MobileAwareNav, {
    items: getVisibleNavItems(role, access, false, teams, duties, shared), role, onNavigate() {},
  })));
  const hrefs = (menu, selector) => menu(selector).map((_, link) => menu(link).attr("href")).get();
  const weeklyTeams = ["music", "service"];
  const spaces = ["/ministry/music", "/ministry/welcome", "/ministry/groups", "/ministry/admin"];
  for (const role of [null, "member", "admin"]) {
    const menu = menuFor(role);
    const quickLinks = role ? ["/", "/bulletin", "/prayer", "/calendar"] : ["/", "/bulletin", "/prayer"];
    assert.deepEqual(hrefs(menu, "nav > .nav-quick-links:first-child a"), quickLinks);
    assert.equal(menu('nav a[href="/"]').length, 1);
    assert.equal(menu('.nav-quick-links a[href="/"]').attr("aria-current"), "page");
    assert.equal(menu('[aria-labelledby="nav-heading-resources"] a[href="/prayer-request"]').text(), "중보기도 요청");
    assert.equal(menu(".nav-worship-teams").length, role === "admin" ? 1 : 0);
  }
  const admin = menuFor("admin");
  const member = menuFor("member");
  assert.deepEqual(member("nav h2").map((_, heading) => member(heading).text()).get(), ["공동체", "내 계정", "안내·문의"]);
  assert.deepEqual(hrefs(member, '[aria-labelledby="nav-heading-personal"] a'), ["/profile", "/permissions"]);
  assert.equal(member('nav a[href="/permissions"]').text(), "내 권한·요청");
  assert.deepEqual(hrefs(member, '[aria-labelledby="nav-heading-resources"] a'), ["/prayer-request", "/guide", "/links", "/feedback"]);
  assert.deepEqual(admin("nav h2").map((_, heading) => admin(heading).text()).get(), ["사역", "운영", "공동체", "내 계정", "안내·문의"]);
  assert.deepEqual(hrefs(admin, '[aria-labelledby="nav-heading-operations"] a'),
    [operationsOverview, "/members", "/attendance", "/groups", "/new-family", "/permissions", "/audit"]);
  const welcome = menuFor("welcome");
  assert.deepEqual(hrefs(welcome, '[aria-labelledby="nav-heading-operations"] a'), ["/new-family", "/attendance", operationsOverview]);
  assert.equal(welcome("nav > section").first().attr("aria-labelledby"), "nav-heading-operations");
  const staff = menuFor("staff");
  assert.deepEqual(hrefs(staff, '[aria-labelledby="nav-heading-operations"] a'), ["/attendance", "/groups", "/members", operationsOverview]);
  assert.equal(admin('nav a[href="/permissions"]').text(), "권한 관리");
  assert.equal(admin('nav a[href="/permissions"]').length, 1);
  assert.deepEqual(hrefs(admin, ".nav-ministry-teams a"), spaces);
  assert.deepEqual(hrefs(admin, ".nav-worship-teams a"), ["/worship", "/worship/cue", "/worship?task=script", ...weeklyTeams.map(team => `/worship/teams/${team}`)]);
  assert.deepEqual(admin(".nav-ministry-disclosure summary").map((_, summary) => admin(summary).text()).get(),
    ["이번 주 예배 준비", "팀별 공간"]);
  assert.equal(admin(".nav-ministry-disclosure[open]").length, 0);
  for (const team of weeklyTeams) {
    const link = admin(`.nav-worship-teams a[href="/worship/teams/${team}"]`);
    assert.equal(link.text(), team === "music" ? "찬양팀 준비" : "예배운영팀 준비");
    assert.equal(link.attr("aria-label"), undefined);
    assert.equal(link.find('svg.nav-icon[aria-hidden="true"]').length, 1);
  }
  assert.equal(admin('.nav-ministry-pages a[href="/ministry/music"]').text(), "찬양팀");
  assert.equal(admin('.nav-ministry-pages a[href="/worship/teams/music"]').length, 0);
  assert.equal(member(".nav-ministry-pages").length, 0);
  assert.deepEqual(hrefs(admin, '[aria-labelledby="nav-heading-ministry"] > .nav-purpose-items a'), ["/sermons"]);
  assert.equal(admin('a[href="/worship?task=script"]').text(), "사회자 대본");
  assert.equal(menuFor("member", ["ministryLead"])('.nav-worship-teams a[href="/worship?task=script"]').length, 1);
  const duties = [{day:"2027-01-03",task:"script"},{day:"2027-01-10",task:"music"}];
  const temporary = menuFor("member", [], [], duties);
  assert.deepEqual(hrefs(temporary, ".nav-worship-teams a"), ["/worship?date=2027-01-03","/worship?date=2027-01-03&task=script"]);
  assert.equal(temporary(".nav-worship-teams a").last().text(), "사회자 대본 · 01/03");
  assert.deepEqual(hrefs(menuFor("member", [], [], [duties[1]]), ".nav-worship-teams a"), ["/worship?date=2027-01-10"]);
  assert.deepEqual(hrefs(temporary, 'a[href^="/worship"]'), ["/worship?date=2027-01-03","/worship?date=2027-01-03&task=script","/worship/teams/music?date=2027-01-10&task=music"]);
  assert.deepEqual(hrefs(menuFor("member", ["pastoral"]), ".nav-worship-teams a"), ["/worship"]);
  assert.equal(temporary(".nav-ministry-pages").length, 0);
  assert.equal(menuFor(null,[],[],duties)('a[href^="/worship"]').length,0);
  const assigned = menuFor("member", [], ["music", "welcome"]);
  assert.deepEqual(hrefs(assigned, ".nav-ministry-teams a"), ["/ministry/music", "/ministry/welcome"]);
  assert.deepEqual(hrefs(menuFor("member", [], ["music"]), ".nav-ministry-teams a"), ["/ministry/music"]);
  assert.deepEqual(hrefs(menuFor("member", [], ["welcome"]), ".nav-ministry-teams a"), ["/ministry/welcome"]);
  assert.deepEqual(hrefs(assigned, ".nav-worship-teams a"), ["/worship", "/worship/cue", "/worship/teams/music"]);
  assert.deepEqual(hrefs(menuFor("member", [], ["welcome"]), ".nav-worship-teams a"), ["/worship", "/worship/cue"]);
  assert.deepEqual(hrefs(menuFor("member", [], [], [], true), ".nav-worship-teams a"), ["/worship", "/worship/cue"]);
  assert.deepEqual(hrefs(menuFor("member", ["pastoral"], [], [], true), ".nav-worship-teams a"), ["/worship", "/worship/cue"]);
  for (const team of ["groups", "admin"]) assert.deepEqual(hrefs(menuFor("member", [], [team]), ".nav-worship-teams a"), ["/worship", "/worship/cue"]);
  const service = menuFor("member", [], ["service"]);
  assert.deepEqual(hrefs(service, ".nav-worship-teams a"), ["/worship", "/worship/cue", "/worship/teams/service"]);
  assert.equal(service(".nav-ministry-pages").length, 0);
  assert.equal(assigned('a[href="/worship?task=script"]').length, 0);
  assert.equal(menuFor(null, ["ministryLead"], ["music"])(".nav-worship-teams").length, 0);
  assert.deepEqual(hrefs(menuFor("member", ["ministryLead"], ["music"]), ".nav-ministry-teams a"), spaces);

  pathname = "/worship/teams/music";
  const prep = menuFor("member", [], ["music", "welcome"]);
  assert.equal(prep(".nav-worship-teams[open]").length, 1);
  assert.equal(prep(".nav-ministry-pages[open]").length, 0);
  assert.deepEqual(hrefs(prep, 'nav [aria-current="page"]'), ["/worship/teams/music?date=2027-01-03"]);
  assert.deepEqual(hrefs(prep, ".nav-ministry-pages a"), [
    "/ministry/music?date=2027-01-03", "/ministry/welcome?date=2027-01-03",
  ]);
  pathname = "/ministry/welcome";
  const teamPage = menuFor("member", [], ["music", "welcome"]);
  assert.equal(teamPage(".nav-worship-teams[open]").length, 0);
  assert.equal(teamPage(".nav-ministry-pages[open]").length, 1);
  assert.equal(teamPage(".nav-ministry-teams a").first().attr("href"), "/ministry/music?date=2027-01-03");
  pathname = "/ministry/music";
  const musicSpace = menuFor("member", [], ["music"]);
  assert.equal(musicSpace(".nav-ministry-pages[open]").length, 1);
  assert.equal(musicSpace(".nav-worship-teams[open]").length, 0);
  assert.deepEqual(hrefs(musicSpace, 'nav [aria-current="page"]'), ["/ministry/music?date=2027-01-03"]);
  assert.deepEqual(hrefs(teamPage, 'nav [aria-current="page"]'), ["/ministry/welcome?date=2027-01-03"]);
  assert.deepEqual(hrefs(teamPage, ".nav-worship-teams a"), [
    "/worship?date=2027-01-03", "/worship/cue?date=2027-01-03", "/worship/teams/music?date=2027-01-03",
  ]);

  pathname = "/worship";
  search = "date=2027-01-03&task=script";
  const host = menuFor("admin");
  assert.deepEqual(hrefs(host, 'nav [aria-current="page"]'), ["/worship?date=2027-01-03&task=script"]);
  assert.equal(host(".nav-worship-teams[open]").length, 1);
  const datedHost = menuFor("member", [], [], [duties[0], {day:"2027-01-10",task:"script"}]);
  assert.deepEqual(hrefs(datedHost, ".nav-worship-teams[open] a"), [
    "/worship?date=2027-01-03", "/worship?date=2027-01-03&task=script", "/worship?date=2027-01-10&task=script",
  ]);
  assert.deepEqual(hrefs(datedHost, 'nav [aria-current="page"]'), ["/worship?date=2027-01-03&task=script"]);
});

test("ministry shortcuts and independent music space preserve team access and the selected week", async () => {
  let items = getVisibleNavItems(null);
  const page = appModuleLoader({ mocks: {
    "next/navigation": {
      redirect: href => { throw new Error(`redirect ${href}`); },
      notFound: () => { throw new Error("not found"); },
    },
    "../../worship/music-actions": { readWorshipMusicPlan: async day => ({ plan: { day, version: 1, ready: true, editable: false, songs: [{ title: "Fixture song", key: "D" }], memo: "", task: null } }) },
    "../../worship/song-archive/actions": { readWorshipSongArchive: async () => ({ versions: [], canImport: false }) },
    "../../worship/duty-actions": { readDutyRoster: async () => [] },
    "./music-team-operations": { MusicTeamOperations: () => null },
    "@/lib/supabase/ministry-team-roster": { readMinistryTeamRoster: async () => [] },
    "@/lib/supabase/render-navigation": {
      getRenderNavigation: async () => ({ items }),
      worshipTeamShortcutPaths: team => team === "welcome" ? ["/new-family", "/attendance"] : [],
    },
  } })("src/app/ministry/[team]/page.tsx").default;
  const visit = (team, date) => page({ params: Promise.resolve({ team }), searchParams: Promise.resolve({ date }) });
  await assert.rejects(visit("missing"), /not found/);
  await assert.rejects(visit("music"), /redirect \//);
  items = getVisibleNavItems("member", [], false, ["music"]);
  await assert.rejects(visit("admin"), /redirect \//);
  items = getVisibleNavItems("member", [], false, ["welcome"]);
  await assert.rejects(visit("music"), /^Error: redirect \/$/);
  items = getVisibleNavItems("member", [], false, [], [{ day: "2027-01-03", task: "music" }]);
  await assert.rejects(visit("music", "2027-01-03"), /^Error: redirect \/$/);
  items = getVisibleNavItems("member", [], false, ["music"]);
  const music = await visit("music", "2027-01-03");
  const musicView = load(renderToStaticMarkup(await music.type(music.props)));
  assert.equal(musicView("h1").text(), "찬양팀");
  assert.ok(musicView('a[href="/worship/teams/music?date=2027-01-03"]').length);
  assert.ok(musicView('a[href="/ministry/music?date=2027-01-03&view=archive"]').length);
  assert.ok(musicView('a[href="/ministry/music?date=2027-01-03&view=rotation"]').length);
  assert.match(musicView("main").text(), /Fixture song/);
  await assert.rejects(visit("welcome", "2027-01-03"), /redirect \/$/);
  items = getVisibleNavItems("welcome", [], false, ["welcome"]);
  const view = load(renderToStaticMarkup(await visit("welcome", "2027-01-03")));
  assert.equal(view("h1").text(), "웰컴팀");
  assert.equal(view('a[href="/new-family#new-family-graduates"]').text(), "이번달 수료자");
  assert.deepEqual(view("main a").map((_, link) => view(link).attr("href")).get(), [
    "/new-family", "/new-family#new-family-graduates", "/attendance?focus=extras#attendance-extra-entry",
  ]);
});

test("navigation owns only the shared help dialog while notifications stay before the account action", () => {
  const app = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => "/guide", useRouter: () => ({}), useSearchParams: () => new URLSearchParams() },
  } });
  const { NavigationMenu } = app("src/components/navigation-tools.tsx");
  for (const [signedIn, inboxMember] of [[false, undefined], [true, undefined], [true, "fixture"]]) {
    const $ = load(renderToStaticMarkup(createElement(NavigationMenu, {
      signedIn, items: [], inboxMember, authEnabled: false,
      initialTextSize: "default", canManageSeasonal: false,
    })));
    assert.equal($('head meta[name="theme-color"]').attr("content"), "#faf9f6");
    const left = $(".brand-header .header-menu-tools .nav-tool");
    assert.deepEqual(left.map((_, node) => $(node).attr("aria-controls")).get(), ["navigation-panel"]);
    assert.equal($('.brand-header [aria-controls="page-help"]').length, 0);
    assert.equal($('dialog#page-help').length, 1);
    const actions = $(".brand-header .header-actions .nav-tool");
    assert.equal(actions.length, inboxMember ? 2 : 1);
    if (inboxMember) assert.ok(actions.first().hasClass("nav-tool-inbox"));
    assert.ok(actions.last().hasClass("nav-tool-account"));
    assert.equal($('button[aria-controls="page-help"]').length, 0);
  }
  assert.doesNotMatch(menu, /\.nav-tool-inbox\s*\{[^}]*position:\s*absolute/);
});

test("signed-in menu links stay mounted during a background access refresh", () => {
  const app = appModuleLoader({ mocks: {
    react: { ...React, useTransition: () => [true, () => {}] },
    "next/navigation": { usePathname: () => "/guide", useRouter: () => ({}), useSearchParams: () => new URLSearchParams() },
  } });
  const { NavigationMenu } = app("src/components/navigation-tools.tsx");
  const $ = load(renderToStaticMarkup(createElement(NavigationMenu, {
    signedIn: true, items: getVisibleNavItems("admin"), authEnabled: false,
    initialTextSize: "default", canManageSeasonal: false,
  })));
  assert.equal($('#navigation-panel nav a[href="/members"]').length, 1);
});

test("only signed-in owners see the separate site season row with the localized selection", () => {
  const app = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => "/", useRouter: () => ({}), useSearchParams: () => new URLSearchParams() },
  } });
  const { NavigationMenu } = app("src/components/navigation-tools.tsx");
  const { LanguageProvider } = app("src/components/language-provider.tsx");
  for (const initialLocale of ["ko", "en"]) {
    for (const [signedIn, canManageSeasonal] of [[true, true], [true, false], [false, true]]) {
      const $ = load(renderToStaticMarkup(createElement(LanguageProvider, { initialLocale },
        createElement(NavigationMenu, { signedIn, canManageSeasonal, items: [], authEnabled: false, initialTextSize: "large" }))));
      assert.equal($(".nav-preferences-appearance select").length, 1);
      const site = $(".nav-site-season");
      assert.equal(site.length, signedIn && canManageSeasonal ? 1 : 0);
      if (!site.length) continue;
      assert.equal(site.find("select").attr("aria-label"), initialLocale === "en" ? "Site-wide seasonal theme" : "전체 사이트 계절 테마");
      assert.equal(site.find("label > span").text(), site.find("option[selected]").text());
    }
  }
});

test("menu keeps the current account and preference controls", () => {
  for (const tag of ["LanguageToggle", "ThemeToggle", "PersonalSeasonalControl", "SeasonalThemeControl"]) {
    assert.match(tools, new RegExp(`<${tag} compact`));
  }
  assert.match(tools, /canManageSeasonal && <div className="nav-preference nav-site-season"[\s\S]*?<SeasonalThemeControl compact/);
  assert.match(tools, /signedIn \? <SignOutButton enabled=\{authEnabled\} compact/);
  assert.match(tools, /href="\/#sign-in"/);
  assert.match(tools, /<PageHelp items=\{visibleItems\} signedIn=\{accountSignedIn\} closeMenu=\{closeMenu\}/);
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


test("current location uses the same authorized destinations as the navigation", () => {
  let pathname = "/groups/years";
  let query = "";
  const { NavigationLocation } = appModuleLoader({
    mocks: { "next/navigation": { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(query) } },
  })("src/components/mobile-aware-nav.tsx");
  const markup = (role, teams = []) => load(renderToStaticMarkup(createElement(NavigationLocation, {
    items: getVisibleNavItems(role, [], false, teams),
  })));
  assert.equal(markup("admin")('[aria-current="page"]').text(), "연도별 편성");
  assert.equal(markup("member")(".nav-current-location").length, 0);
  pathname = "/members/fixture";
  assert.equal(markup("admin")('[aria-current="page"]').text(), "멤버 상세");
  assert.equal(markup(null)(".nav-current-location").length, 0);
  pathname = "/worship/teams/music";
  assert.equal(markup("member", ["music"])('[aria-current="page"]').text(), "찬양팀 준비");
  pathname = "/ministry/music";
  assert.equal(markup("member", ["music"])('[aria-current="page"]').text(), "찬양팀");
  pathname = "/ministry/welcome";
  assert.ok(markup("member", ["welcome"])('[aria-current="page"]').text().length);
  assert.equal(markup("member", ["music"])(".nav-current-location").length, 0);
  pathname = "/worship";
  assert.equal(markup("admin")('[aria-current="page"]').text(), "예배 준비 대시보드");
  query = "task=script";
  assert.equal(markup("admin")('[aria-current="page"]').text(), "사회자 대본");
});

test("wide pin is opt-in, and notification preferences reuse the signed-in inbox", () => {
  assert.match(tools, /aria-pressed=\{pinned\}/);
  assert.match(tools, /if \(!pinned\) closeMenu\(\)/);
  assert.match(menu, /@media \(min-width: 1180px\) and \(min-height: 501px\)/);
  assert.match(menu, /margin-inline-start: var\(--pinned-sidebar-width\)/);
  assert.match(tools, /accountSignedIn && inboxMember \? \(\) => notificationSettings.current\?\.openSettings/);
  const notification = read("../src/components/notification-center.tsx");
  assert.match(notification, /openSettings: \(\) => open\(true\)/);
  assert.match(notification, /setSettings\(showSettings\)/);
});

test("role priorities reorder only authorized destinations, leaving the public quick row and grouping intact", () => {
  for (const [role, grants, teams, firstGroup, firstWork] of [
    [null, [], [], "community", "/community"],
    ["member", [], [], "community", "/community"],
    ["member", ["newFamily"], [], "operations", "/new-family"],
    ["member", ["attendanceCheck"], [], "operations", "/attendance"],
    ["member", [], ["service"], "ministry", "/worship"],
    ["owner", [], [], "ministry", "/worship"],
    ["admin", [], [], "ministry", "/worship"],
    ["leader", [], [], "operations", "/attendance"],
    ["staff", [], [], "operations", "/attendance"],
    ["assistant", [], [], "operations", "/attendance"],
    ["welcome", [], [], "operations", "/new-family"],
  ]) {
    const items = getVisibleNavItems(role, grants, true, teams);
    const groups = getRoleNavGroups([...items, ...items], role);
    assert.deepEqual(routes(groups[0].items), role ? ["/", "/bulletin", "/prayer", "/calendar"] : ["/", "/bulletin", "/prayer"]);
    assert.equal(groups[1].id, firstGroup);
    assert.equal(groups[1].items[0].href, firstWork);
    assert.deepEqual(sorted(routes(groups.flatMap(group => group.items))), sorted(routes(items)));
    for (const group of groups) assert.ok(group.items.every(item => item.section === group.id));
  }
});

test("home shortcuts have at most three authorized links with task-specific attendance entry", () => {
  const check = { canCheck: true, canManageExtraCounts: false };
  const extras = { canCheck: false, canManageExtraCounts: true };
  for (const [role, grants, teams, attendance, expected] of [
    [null, [], [], null, []],
    ["member", [], [], null, ["/prayer", "/community", "/links"]],
    ["member", [], ["service"], null, ["/worship", "/sermons", "/prayer"]],
    ["member", ["attendanceManage"], [], extras, ["/attendance?focus=extras", "/prayer", "/community"]],
    ["member", ["newFamily", "attendanceCheck"], [], check, ["/new-family", "/attendance#attendance-checklist", "/prayer"]],
    ["owner", [], [], check, ["/worship", "/operations/overview", "/members"]],
    ["admin", [], [], check, ["/worship", "/operations/overview", "/members"]],
    ["leader", [], [], check, ["/attendance#attendance-checklist", "/groups", "/worship"]],
    ["staff", [], [], check, ["/attendance#attendance-checklist", "/groups", "/members"]],
    ["assistant", [], [], check, ["/attendance#attendance-checklist", "/operations/overview", "/prayer"]],
    ["welcome", [], [], extras, ["/new-family", "/attendance?focus=extras", "/operations/overview"]],
  ]) {
    const items = getVisibleNavItems(role, grants, true, teams);
    const shortcuts = getHomeShortcuts(role, [...items, ...items], attendance);
    assert.deepEqual(Array.from(shortcuts.items, shortcut => shortcut.href), expected);
    assert.equal(shortcuts.prioritized, expected.length > 0 && expected[0] !== "/prayer");
    assert.ok(shortcuts.items.every(shortcut => items.some(item => item.href === shortcut.destination)));
  }
  assert.deepEqual(Array.from(getHomeShortcuts("member", getVisibleNavItems("member")).items, item => item.href), ["/prayer", "/links"]);
  const filtered = getVisibleNavItems("welcome").filter(item => item.href !== "/attendance" && item.href !== "/new-family");
  assert.ok(getHomeShortcuts("welcome", filtered, extras).items.every(item => item.destination !== "/attendance" && item.destination !== "/new-family"));
});
