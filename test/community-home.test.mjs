import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("public home prioritizes bulletin and links without a prayer shortcut", () => {
  const home = read("../src/components/auth-panel.tsx");
  assert.match(home, /href="\/bulletin"/);
  assert.match(home, /href="\/links"/);
  assert.ok(home.indexOf('className="newave-landing-account"') < home.indexOf("{edition}"));
  assert.doesNotMatch(home, /href="\/prayer"|login-chips|공동체 관리/);
  assert.match(home, /useLanguage/);
  assert.match(home, /<GoogleSignIn \/>/);
});

test("desktop navigation keeps icon columns and utility alignment stable", () => {
  const css = read("../src/app/editorial.css");
  assert.match(css, /grid-template-columns: 24px minmax\(0, 1fr\)/);
  assert.match(css, /\.brand-header \{ display: grid; grid-template-columns: minmax\(0, 1fr\) 44px minmax\(0, 1fr\)/);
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

test("guest home places sign-in, the guide and privacy link between the public bulletin and shortcuts", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const { GuestCover } = appModuleLoader({
    mocks: { "@/components/language-provider": language, "../language-provider": language },
  })("src/components/member-space/navigation.tsx");
  const $ = load(renderToStaticMarkup(createElement(GuestCover, { edition: createElement("article") })));
  assert.equal($("article + .mx-guest-access .mx-guest-sign-in #sign-in + .mx-guest-assistance").length, 1);
  const links = $(".mx-guest-assistance a");
  assert.deepEqual(links.map((_, el) => $(el).attr("href")).get(), ["/guide", "/privacy"]);
  assert.deepEqual(links.map((_, el) => $(el).text()).get(), ["firstVisitGuide", "privacyLink"]);
  assert.equal(links.find('svg[aria-hidden="true"]').length, 2);
  assert.equal($(".mx-guest-sign-in + .mx-guest-shortcuts a .mx-shortcut-compact").length, 4);
  const styles = read("../src/app/mobile-first.css");
  assert.match(styles, /\.mx-cover-guest \.mx-guest-access \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.equal($("footer").length, 0);
  assert.doesNotMatch($(".mx-cover-guest").text(), /THE WEEKLY WAVE|mxGroup/);
});

test("the public privacy policy renders the operational retention and AI notice in both languages", () => {
  for (const [locale, sharing, archive, automaticDeletion, backup] of [
    ["ko", "기본 7일이 지나면 참석자 공유가 끝납니다", "나의 공간 → 함께 나눈 기도제목에 남습니다", "자동 삭제 기한", "30일"],
    ["en", "sharing with attendees ends seven days", "stay in My Space → Shared prayers after sharing ends", "no automatic deletion deadline", "30 days"],
  ]) {
    const getModule = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => messages[key] }) },
    } });
    const { privacyKo, privacyEn } = getModule("src/lib/privacy-messages.ts");
    const messages = locale === "ko" ? privacyKo : privacyEn;
    const { PrivacyPolicy } = getModule("src/app/privacy/privacy-policy.tsx");
    const $ = load(renderToStaticMarkup(createElement(PrivacyPolicy)));
    const content = $("main").text();
    assert.equal($("main").attr("lang"), locale);
    assert.ok(content.includes(sharing));
    assert.ok(content.includes(locale === "ko" ? "출석과 관계없이 공유 당시부터 같은 순" : "regardless of attendance"));
    assert.ok(content.includes(locale === "ko" ? "수정해도 기한은 늘지 않습니다" : "Editing does not extend it"));
    assert.ok(content.includes(archive));
    assert.ok(content.includes(automaticDeletion));
    assert.ok(content.includes(backup));
    const birthdayVisibility = locale === "ko"
      ? "로그인한 등록 멤버에게만 이번 달 생일자의 이름과 생일 월·일이 보입니다."
      : "Only signed-in registered members can see the names and birthday dates (month and day) of members with birthdays this month.";
    const accessSection = $("details").filter((_, section) => $(section).find("summary span").text() === messages.privacyAccessTitle);
    assert.ok(accessSection.text().includes(birthdayVisibility));
    assert.match(content, /OpenAI/);
    assert.doesNotMatch(content, /SerpApi|90일|90 days|6개월|6 months|10년|10 years|12개월|12 months/i);
  }
});

test("first-use guide starts collapsed and shows only examples for enabled features", () => {
  const topics = ["registrationLinkTitle", "bulletin", "mxPrayer", "guideAfterApproval", "navPreferences"];
  for (const [locale, memberExperience, examples] of [
    ["ko", true, ["bulletin", "prayer", "settings"]],
    ["en", true, ["bulletin", "prayer", "settings"]],
    ["en", false, ["settings"]],
  ]) {
    const getModule = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => key }) },
    } });
    const { FirstVisitGuide } = getModule("src/app/guide/first-visit-guide.tsx");
    const $ = load(renderToStaticMarkup(createElement(FirstVisitGuide, { memberExperience })));
    assert.deepEqual($("details summary > span").toArray().map(element => $(element).text()), topics);
    assert.equal($("details[open]").length, 0);
    const privacy = $('article > a[href="/privacy"]');
    assert.equal(privacy.length, 1);
    assert.equal(privacy.text(), "privacyLink");
    const imagePaths = $("details img").toArray().map(element => $(element).attr("src"));
    assert.deepEqual(imagePaths, examples.map(topic => `/guide/${topic}-${locale}.webp`));
    for (const path of imagePaths) assert.ok(readFileSync(new URL(`../public${path}`, import.meta.url)).length > 0);
    assert.equal($('details a[href="/space"]').length, Number(memberExperience));
    assert.equal($('details a[href="/profile"]').length, Number(!memberExperience));
  }
});

test("guest login uses the same Google button and first-login help in every account surface", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  for (const clientId of [undefined, "123-abc.apps.googleusercontent.com"]) {
    const getModule = appModuleLoader({
      mocks: { "@/components/language-provider": language, "../language-provider": language },
      globals: { process: { env: { NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID: clientId } } },
    });
    const { Login } = getModule("src/components/member-space/common.tsx");
    for (const props of [{ path: "/" }, { path: "/space" }, { path: "/prayer#notes", note: "prayer" }]) {
      const $ = load(renderToStaticMarkup(createElement(Login, { viewer: "guest", ...props })));
      const notice = $(".google-sign-in-note");
      assert.equal(notice.text(), "homeRegistrationNote");
      assert.equal($(".mx-login > p").text(), props.note === "prayer" ? "mxReflectionGuest" : props.path === "/" ? "" : "mxGuest");
      if (clientId) {
        assert.equal($(".google-identity-slot:not([hidden])").length, 1);
        assert.equal($(".google-sign-in button").length, 0);
      } else {
        const button = $(".google-button");
        assert.equal($(".google-identity-slot").length, 0);
        assert.equal(button.text(), "homeGoogleSignIn");
        assert.equal(button.attr("aria-busy"), "false");
        assert.equal(button.attr("aria-describedby"), notice.attr("id"));
      }
    }
    const pending = load(renderToStaticMarkup(createElement(Login, { viewer: "pending", path: "/prayer#notes", note: "prayer" })));
    assert.equal(pending(".google-sign-in").length, 0);
    assert.equal(pending(".mx-primary").text(), "mxConnect");
  }
  const signIn = read("../src/components/google-sign-in.tsx");
  assert.match(signIn, /disabled=\{pending\}/);
  assert.match(signIn, /role="alert"/);
  assert.match(signIn, /provider: "google"/);
  assert.match(signIn, /window.location.origin\}\/auth\/callback/);
  assert.match(read("../src/app/quiet-wave.css"), /\.google-button::before[^}]*url\("\/google-g\.png"\)/);
  assert.ok(readFileSync(new URL("../public/google-g.png", import.meta.url)).length > 0);
});

test("the registered home uses a shared read-only view and moves role tools to operations", () => {
  const page = read("../src/app/page.tsx");
  const operations = read("../src/app/operations/overview/page.tsx");
  assert.match(page, /<AppPageGate data=\{data\}>/);
  assert.doesNotMatch(page, /authPanel=|<GuestCover|<PublicWeeklyEdition/);
  const gate = read("../src/components/app-page-gate.tsx");
  assert.match(gate, /<GuestCover edition=\{/);
  assert.match(gate, /<PublicWeeklyEdition \/>/);
  assert.match(page, /data.status !== "member-home"[\s\S]*<CommunityHome/);
  assert.match(page, /birthdays=\{data.birthdays\}/);
  assert.doesNotMatch(page, /data\.user\.role|DashboardOverview|OpenCheckIns|getDashboardData/);
  assert.match(operations, /data.status === "restricted"\) redirect\("\/"\)/);
  assert.match(operations, /<OperationsCheckIns[\s\S]*<DashboardOverview/);
  assert.doesNotMatch(operations, /OperationsBirthdays|get_dashboard_birthdays|DashboardBirthdays/);
  assert.match(operations, /data.status === "ready" \? await readWeeklyOverview/);
  const nav = read("../src/components/member-space/navigation.tsx");
  assert.match(nav, /\["\/", navMessageKeys\["\/"\], House\]/);
  assert.match(nav, /s.eligible && s.state === "open" && !s.confirmed/);
});

test("guest bulletin art follows the published date and skips non-ready states", () => {
  const getModule = appModuleLoader({ mocks: {
    "./language-provider": { useLanguage: () => ({ locale: "en", t: key => key }) },
  } });
  const { WeeklyEditionLink } = getModule("src/components/weekly-edition.tsx");
  const render = (date, state) => load(renderToStaticMarkup(createElement(WeeklyEditionLink, { date, state })));
  for (const month of ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]) {
    const day = `2027-${month}-01`;
    const link = render(day, "ready")('a[href="/bulletin"]');
    assert.equal(link.attr("data-month"), month);
    assert.equal(link.find("time").attr("datetime"), day);
  }
  for (const state of ["empty", "unavailable", "loading"]) {
    assert.equal(render("2027-04-04", state)("a[data-month], time").length, 0);
  }
});

test("member home puts linked news directly below the bulletin and before events and birthdays", () => {
  let locale = "ko";
  const getModule = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => "/", useRouter: () => ({}) },
    "@/components/language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
  } });
  const { translate } = getModule("src/lib/i18n.ts");
  const { CommunityHome } = getModule("src/components/community-home.tsx");
  const { getHomeShortcuts, getVisibleNavItems } = getModule("src/lib/navigation.ts");
  const title = { ko: "겨울 수련회", en: "Winter retreat" };
  const render = (props = {}) => load(renderToStaticMarkup(createElement(CommunityHome, {
    widgets: { memberId: "demo", teams: [], workShortcuts: getHomeShortcuts("member", getVisibleNavItems("member", [], true)) }, today: "2026-12-25",
    edition: { date: "2026-12-27", title: { ko: "빛", en: "Light" } }, editionState: "ready",
    notes: [], birthdays: { month: 12, members: [] }, events: [], showCommunity: true,
    announcements: [
      { id: "a", title, theme:"trip", status: "deadline", deadline: "2027-01-03" },
      { id: "b", theme:"night", title: { ko: "예배 일정", en: "Services" }, status: "important" },
    ], ...props,
  })));
  const home = render();
  const dateParts = $ => $('h1 time span[aria-hidden="true"]').map((_, el) => $(el).text()).get();
  assert.deepEqual(dateParts(home), ["12.25", "12월 25일", "금요일"]);
  assert.equal(home("h1 time[aria-label]").length, 0);
  assert.equal(home("h1 time .visually-hidden").text(), "2026년 12월 25일 금요일");
  assert.equal(home('header button[aria-controls="home-options"]').attr("aria-label"), translate("ko", "homeCustomize"));
  const newYear = render({ today: "2027-01-01" });
  assert.equal(newYear('a[href="/bulletin"]').attr("data-month"), "12");
  const january = render({ edition: { date: "2027-01-03", title } });
  assert.equal(january('a[href="/bulletin"]').attr("data-month"), "01");
  assert.equal(newYear("header time").length, 1);
  assert.deepEqual(dateParts(newYear), ["01.01", "1월 1일", "금요일"]);
  const dateRow = newYear("h1").parent();
  assert.equal(dateRow.nextAll("[data-month]").find("span").length, 10);
  assert.deepEqual(dateRow.nextAll(":not([data-month])").find("span").map((_, el) => newYear(el).text()).get(),
    ["누가복음 2장 11절", "마태복음 28장 6절", "사무엘상 7장 12절", "이사야 43장 19절"]);
  assert.equal(newYear("h1 time").attr("datetime"), "2027-01-01");
  assert.equal(home('a[href="/bulletin"] time').attr("datetime"), "2026-12-27");
  assert.equal(home('a[href="/bulletin"] h2').text(), "빛");
  assert.equal(home('a[href="/bulletin#news"]').length, 1);
  assert.equal(home('a[href^="/bulletin#news?"] time').text(), "1월 3일 마감");
  assert.deepEqual(home('main a[href^="/bulletin#news?"]').map((_, el) => home(el).attr("href")).get(),
    ["/bulletin#news?day=2026-12-27&id=a", "/bulletin#news?day=2026-12-27&id=b"]);
  const order = home('main a[href="/bulletin"], main a[href="/bulletin#news"], #home-agenda-title, #dashboard-birthdays-title, main a[href="/prayer"]')
    .map((_, el) => home(el).attr("id") || home(el).attr("href")).get();
  assert.deepEqual(order, ["/bulletin", "/bulletin#news", "home-agenda-title", "dashboard-birthdays-title", "/prayer"]);
  const welcome = render({ widgets: { memberId: "demo", teams: [],
    workShortcuts: getHomeShortcuts("welcome", getVisibleNavItems("welcome", [], true),
      { canCheck: false, canManageExtraCounts: true }) } });
  const shortcutNav = welcome('nav[aria-label="' + translate("ko", "navQuickLinks") + '"]');
  assert.deepEqual(shortcutNav.find("a").map((_, el) => welcome(el).attr("href")).get(),
    ["/new-family", "/attendance?focus=extras", "/operations/overview"]);
  assert.equal(shortcutNav.find('a[href="/attendance?focus=extras"]').text(), translate("ko", "atExtra"));
  assert.equal(welcome('nav[aria-label="' + translate("ko", "navQuickLinks") + '"]').length, 1);
  assert.deepEqual(welcome('main a[href="/bulletin#news"], main a[href="/new-family"], #home-agenda-title')
    .map((_, el) => welcome(el).attr("id") || welcome(el).attr("href")).get(),
    ["/bulletin#news", "/new-family", "home-agenda-title"]);
  assert.equal(home("#dashboard-recent-notes").length, 0);
  assert.match(render({ notes: null })("#dashboard-recent-notes").text(), /잠시 후 다시 확인/);
  const event = { id: "one", date: "2026-12-27", title, time: "14:00" };
  const notes = [1, 2, 3].map(n => ({ memberId: String(n), memberName: "이름 " + n, message: "안녕하세요", updatedAt: "2026-12-25T12:00:00Z" }));
  const short = render({ events: [event], notes });
  assert.equal(short("#home-events small").text(), "오후 2시");
  assert.equal(short('#home-agenda-title button, #dashboard-recent-notes button:not([data-profile-name][aria-haspopup=dialog]), button[aria-controls="home-events"]').length, 0);
  assert.equal(short('a[href="/calendar"]').length, 1);
  const dayLink = short("#home-events li > a");
  assert.equal(dayLink.attr("href"), "/calendar?date=2026-12-27#calendar-selected-date");
  assert.equal(dayLink.find("time").attr("datetime"), event.date);
  assert.match(dayLink.text(), /캘린더에서 이 날짜의 일정 보기/);
  assert.equal(dayLink.find("small").text(), "오후 2시");
  assert.equal(dayLink.find("a,button").length, 0);
  const room = { ko: "소그룹실", en: "Small group room" };
  const nextYear = { ...event, id: "private-id", date: "2027-01-03", location: room };
  const agenda = render({ events: [nextYear, { ...nextYear, id: "other", time: "", allDay: true }] });
  assert.deepEqual(agenda("#home-events a").map((_, el) => agenda(el).attr("href")).get(),
    Array(2).fill("/calendar?date=2027-01-03#calendar-selected-date"));
  assert.deepEqual(agenda("#home-events small").map((_, el) => agenda(el).text()).get(), ["오후 2시 · 소그룹실", "종일 · 소그룹실"]);
  for (const events of [[], null]) {
    const blank = render({ events });
    assert.equal(blank("#home-events a").length, 0);
    assert.equal(blank('a[href="/calendar"]').length, 1);
    assert.match(blank("main").text(), events ? /다가오는 일정이 없습니다/ : /잠시 후 다시 확인/);
  }
  assert.equal(short('time[aria-current="date"]').length, 0);
  const current = render({
    today: event.date, events: [event, { ...event, id: "tomorrow", date: "2026-12-28" }],
    birthdays: { month: 12, members: [{ name: "First", day: 27 }, { name: "Second", day: 28 }] },
  });
  assert.deepEqual(current('time[aria-current="date"]').map((_, el) => current(el).attr("datetime")).get(),
    ["2026-12-27", "12-27"]);
  assert.match(current("#home-events time").first().text(), /오늘/);
  assert.match(current('time[datetime="12-27"]').text(), /오늘/);
  assert.equal(current('time[datetime="12-28"]').text().includes("오늘"), false);
  const month = { month: 12, members: [1, 12, 23, 27, 27, 28, 30].map((day, i) => ({ day, name: String(i) })) };
  for (const day of [26, 27, 31]) {
    const compact = render({ today: `2026-12-${day}`, birthdays: month });
    assert.deepEqual(compact("#home-birthday-days time").map((_, el) => compact(el).attr("datetime")).get(),
      ["12-27", "12-28", "12-30"]);
    assert.equal(compact("#home-birthday-days ul li").length, 4);
    assert.equal(compact('button[aria-controls="home-birthday-days"]').attr("aria-expanded"), "false");
  }
  const longer = render({
    events: [event, { ...event, id: "two" }, { ...event, id: "three" }],
    notes: Array.from({ length: 24 }, (_, index) => ({ ...notes[0], memberId: String(index) })),
  });
  assert.equal(longer("#home-events li").length, 3);
  assert.equal(longer("#dashboard-recent-notes-list article").length, 3);
  assert.equal(longer("#dashboard-recent-notes-title").text(), "공동체 한마디");
  for (const id of ["home-events", "dashboard-recent-notes-list"]) {
    const toggle = longer(`button[aria-controls="${id}"]`);
    assert.equal(toggle.length, 1);
    assert.ok(toggle.parent().is("h2"));
    assert.equal(toggle.attr("aria-expanded"), String(id === "home-events"));
  }
  locale = "en";
  assert.equal(render({ notes })("#dashboard-recent-notes-title").text(), "Community notes");
  const en = render({ announcements: [{ id: "a", title, theme:"trip", status: "today", deadline: "2026-12-25" }] });
  assert.equal(render({ events: [event] })("#home-events small").text(), "2 PM");
  const venue = render({ events: [{ ...nextYear, time: "" }] });
  assert.equal(venue("#home-events small").text(), "Small group room");
  assert.match(venue("#home-events a").text(), /View this day in the calendar/);
  const nextMonth = render({ today: "2027-01-27", events: [event],
    birthdays: { month: 12, members: [{ name: "Fixture", day: 27 }] } });
  assert.equal(nextMonth('time[aria-current="date"]').length, 0);
  assert.match(render({ today: event.date, events: [event] })("#home-events time").text(), /Today/);
  assert.deepEqual(dateParts(en), ["12.25", "Dec 25", "Friday"]);
  assert.equal(en("h1 time .visually-hidden").text(), "Friday, December 25, 2026");
  assert.equal(en('a[href^="/bulletin#news?"] time').text(), "Due today");
  assert.equal(en('a[href="/bulletin"] h2').text(), "Light");
  const empty = render({ edition: null, editionState: "empty", announcements: [] });
  assert.equal(empty('a[href="/bulletin#news"]').length, 0);
  assert.equal(empty('a[href="/bulletin"] time').length, 0);
  assert.equal(empty('a[href="/bulletin"][data-month]').length, 0);
  assert.equal(empty("#home-edition-title").text(), translate("en", "editionEmpty"));
});

test("home defaults to assigned teams and limits task and operational links to visible destinations", async () => {
  const mocks = {
    "./member-space": { spaceEnabled: true },
    "./worship-team-access": { readWorshipTeamAssignments: async () => assigned },
  };
  let assigned = [];
  const getModule = appModuleLoader({ mocks });
  const { getVisibleNavItems } = getModule("src/lib/navigation.ts");
  const { worshipTeamShortcutPaths } = getModule("src/lib/supabase/render-navigation.ts");
  let navigation;
  mocks["./render-navigation"] = { getRenderNavigation: async () => navigation, worshipTeamShortcutPaths };
  const { getHomeWidgets } = getModule("src/lib/supabase/home-widgets.ts");
  const { useHomeWidgets, MinistryWidgets } = getModule("src/components/home-widgets.tsx");
  function Preview(props) {
    const { activeTeams } = useHomeWidgets(props);
    return createElement(MinistryWidgets, { teams: activeTeams });
  }
  async function render(role, teams, access = []) {
    assigned = teams;
    navigation = { role, items: getVisibleNavItems(role, access, true, teams), access, inboxMember: "demo" };
    const widgets = await getHomeWidgets();
    const $ = load(renderToStaticMarkup(createElement(Preview, widgets)));
    return { available: widgets.teams.length, links: $("a").map((_, item) => $(item).attr("href")).get() };
  }
  assert.deepEqual(await render(null, ["music"]), { available: 0, links: [] });
  assert.deepEqual(await render("member", []), { available: 0, links: [] });
  assert.deepEqual(await render("admin", []), { available: 5, links: [] });
  assert.deepEqual((await render("member", ["music", "welcome"])).links, [
    "/ministry/music", "/worship/teams/music?task=music", "/ministry/welcome",
  ]);
  assert.deepEqual((await render("member", ["welcome"], ["newFamily"])).links, ["/ministry/welcome", "/new-family"]);
  assert.deepEqual((await render("welcome", ["welcome"])).links, ["/ministry/welcome", "/attendance?focus=extras", "/new-family"]);
  assert.deepEqual((await render("admin", ["service"])).links, [
    "/worship/teams/service", "/worship/teams/service?task=ads", "/worship/teams/service?task=sermonSlides", "/worship/teams/service?task=adSlides", "/worship/teams/service?task=bulletin", "/sermons",
  ]);
  assert.deepEqual((await render("member", ["groups"])).links, ["/ministry/groups", "/calendar", "/sermons"]);
  assert.deepEqual((await render("member", ["admin"])).links, ["/ministry/admin", "/calendar", "/links"]);
});

test("attendance home widget uses existing navigation and role grants without fetching attendance data", async () => {
  let navigation;
  const mocks = {
    "./member-space": { spaceEnabled: true },
    "./worship-team-access": { readWorshipTeamAssignments: async () => [] },
    "./render-navigation": { getRenderNavigation: async () => navigation, worshipTeamShortcutPaths: () => [] },
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => translate("ko", key) }) },
  };
  const getModule = appModuleLoader({ mocks });
  const { getVisibleNavItems } = getModule("src/lib/navigation.ts");
  const { translate } = getModule("src/lib/i18n.ts");
  const { getHomeWidgets } = getModule("src/lib/supabase/home-widgets.ts");
  const { useHomeWidgets, MinistryWidgets, WidgetSettings } = getModule("src/components/home-widgets.tsx");
  function Preview(props) {
    const settings = useHomeWidgets(props);
    return createElement("main", null,
      createElement(WidgetSettings, settings),
      createElement(MinistryWidgets, { teams: settings.activeTeams, attendance: settings.activeAttendance }));
  }
  async function render(role, access = [], hideAttendance = false) {
    const items = getVisibleNavItems(role, access);
    navigation = { role, items: hideAttendance ? items.filter(item => item.href !== "/attendance") : items,
      access, inboxMember: role ? "demo" : undefined };
    const widgets = await getHomeWidgets();
    const $ = load(renderToStaticMarkup(createElement(Preview, widgets)));
    const card = $('nav[aria-label="출석"]');
    const toggle = $('button[aria-label="' + translate("ko", "homeRemoveWidget").replace("{name}", "출석") + '"]');
    return { card: card.length, toggle: toggle.length, links: card.find("a").map((_, a) => [$(a).attr("href"), $(a).text()]).get() };
  }
  const checkLinks = ["/attendance", "출석", "/attendance#attendance-checklist", "출석 체크",
    "/attendance#attendance-members", "멤버별", "/attendance#attendance-stats", "통계"];
  for (const role of ["owner", "admin", "leader", "staff", "assistant"]) {
    assert.deepEqual(await render(role), { card: 1, toggle: 1, links: checkLinks });
  }
  assert.deepEqual(await render("member", ["attendanceCheck"]), { card: 1, toggle: 1, links: checkLinks });
  const extras = ["/attendance", "출석", "/attendance?focus=extras", "예배 추가 출석", "/attendance#attendance-stats", "통계"];
  assert.deepEqual(await render("welcome"), { card: 1, toggle: 1, links: extras });
  assert.deepEqual(await render("member", ["attendanceManage"]), { card: 1, toggle: 1, links: extras });
  for (const role of [null, "member"]) assert.deepEqual(await render(role), { card: 0, toggle: 0, links: [] });
  assert.deepEqual(await render("admin", [], true), { card: 0, toggle: 0, links: [] });
  const hidden = load(renderToStaticMarkup(createElement(MinistryWidgets, { teams: [], attendance: null })));
  assert.equal(hidden("nav").length, 0);
  const settings = load(renderToStaticMarkup(createElement(WidgetSettings, {
    visible: id => id !== "attendance", teams: [], attendance: { canCheck: true, canManageExtraCounts: false },
    choices: { attendance: false }, temporary: false, save: () => {},
  })));
  const add = settings('button[aria-label="' + translate("ko", "homeAddWidget").replace("{name}", "출석") + '"]');
  assert.equal(add.attr("aria-pressed"), "false");
  const source = read("../src/lib/supabase/home-widgets.ts");
  assert.doesNotMatch(source, /attendance_records|attendance_events|\.from\(|\.rpc\(/);
  assert.match(read("../src/components/community-home.tsx"), /attendance=\{activeAttendance\}/);
});

test("home uses current published content, limits priority news, and merges upcoming dates across months", () => {
  const loadModule = appModuleLoader({ globals: { crypto: globalThis.crypto } });
  const { emptyBulletinContent } = loadModule("src/lib/bulletin-content.ts");
  const { projectHomeBulletin, homeAnnouncements, homeUpcomingEvents } = loadModule("src/lib/community-home.ts");
  const item = (id, title, properties = {}) => ({ id, title, body:"", person:"", url:"", image:"", standing:false, ...properties });
  const content = emptyBulletinContent();
  const section = name => content.sections.find(item => item.title === name);
  section("예배 순서").rows = [item("sermon","말씀",{body:"공개 제목",en:{body:{source:"공개 제목",value:"Published sermon"}}})];
  section("말씀노트").visible = false;
  section("말씀노트").rows = [item("private","숨긴 노트",{ body:"Private marker" })];
  section("광고").rows = [
    item("expired","지난 공지",{announcementPriority:"deadline",deadlineDate:"2027-01-29"}),
    item("now","오늘 공지",{announcementPriority:"deadline",deadlineDate:"2027-01-31"}),
    item("important","중요 공지",{announcementPriority:"important"}),
    item("third","세 번째",{announcementPriority:"important"}),
  ];
  section("캘린더").rows = [item("prayer","기도회",{
    person: "새가족실", en:{title:{source:"기도회",value:"Prayer meeting"}, person:{source:"새가족실",value:"Welcome room"}},
    schedule:{date:"2027-02-03",time:"19:30",allDay:false,sourceId:""},
  })];
  const snapshot = { title:"주보", published:true, event_date:"2027-01-31", content, draft_content:{private:"Draft marker"} };
  const bulletin = projectHomeBulletin(snapshot);
  assert.equal(bulletin.title.en, "Published sermon");
  assert.doesNotMatch(JSON.stringify(bulletin), /Private marker|Draft marker/);
  assert.equal(projectHomeBulletin({...snapshot, published:false}), null);
  assert.deepEqual(Array.from(homeAnnouncements(bulletin,"2027-01-31"), event=>event.id), ["now","important","third"]);
  assert.deepEqual(Array.from(homeAnnouncements(bulletin,"2027-02-01"), event=>event.id), ["important","third"]);
  const events = homeUpcomingEvents([
    {id:"past",eventDate:"2027-01-30",title:"지난 일정",description:""},
    {id:"same",eventDate:"2027-02-03",title:"기도회",description:"19:30"},
    {id:"next",eventDate:"2027-03-01",title:"삼월 모임",description:""},
    {id:"later",eventDate:"2027-03-02",title:"범위 밖",description:""},
  ], bulletin.calendar, "2027-01-31");
  assert.deepEqual(Array.from(events, event=>[event.id,event.date,event.time]), [
    ["same","2027-02-03","19:30"],["next","2027-03-01",""],
  ]);
  assert.equal(events[0].title.en, "기도회", "matching manual entries keep their original title");
  assert.equal(events[0].location.en, "Welcome room");
  assert.equal(bulletin.time, content.time);
  assert.equal(homeUpcomingEvents([], bulletin.calendar, "2027-01-31")[0].title.en, "Prayer meeting");
  const schedule = [3, 2, 4, 1].map(n => ({
    id: String(n), title: String(n), eventDate: "2027-01-31", description: "1" + n + ":00",
  }));
  const firstThree = homeUpcomingEvents(schedule, bulletin.calendar, "2027-01-31");
  const preview = homeUpcomingEvents(schedule, null, "2027-01-31", 32);
  assert.deepEqual(Array.from(preview, event => event.id), ["1","2","3","4"]);
  assert.deepEqual(Array.from(firstThree, event => event.id), ["1","2","3"]);
  section("예배 순서").rows[0].body = "수정 게시";
  assert.equal(projectHomeBulletin(snapshot).title.ko, "수정 게시");
  assert.equal(projectHomeBulletin(snapshot).title.en, "수정 게시");
});

test("home expires only finished events, keeps undated notices and prioritizes today's actions", () => {
  const getModule = appModuleLoader({ globals: { crypto: globalThis.crypto } });
  const { emptyBulletinContent, newBulletinRow } = getModule("src/lib/bulletin-content.ts");
  const { projectHomeBulletin, homeAnnouncements } = getModule("src/lib/community-home.ts");
  const content = emptyBulletinContent();
  const ads = content.sections.find(section => section.title === "광고");
  const calendar = content.sections.find(section => section.title === "캘린더");
  const pinned = (id, body) => ({ ...newBulletinRow(id), id, body, announcementPriority: "important" });
  ads.rows = [pinned("송구영신예배", "12월 31일 본당에서 예배를 드립니다."),
    pinned("상시", "문의는 안내 데스크로 해주세요."), pinned("연속", "12월 29일")];
  calendar.rows = ["2026-12-29", "2027-01-02"].map((date, i) => ({
    ...newBulletinRow("연속"), id: "cal-" + i, schedule: { date, time: "15:00", allDay: false, sourceId: "연속" },
  }));
  const snapshot = { published: true, event_date: "2026-12-27", content };
  const bulletin = projectHomeBulletin(snapshot);
  const ids = (day, source = bulletin) => Array.from(homeAnnouncements(source, day), item => item.id);
  assert.equal(ids("2026-12-31")[0], "송구영신예배");
  assert.deepEqual(ids("2027-01-01"), ["상시", "연속"]);
  assert.deepEqual(ids("2027-01-02"), ["연속", "상시"]);
  assert.deepEqual(ids("2027-01-03"), ["상시"]);
  assert.equal(ads.rows.length, 3, "home filtering does not edit the bulletin");
  ads.rows.push({ ...newBulletinRow("행사"), id: "행사", body: "1월 1일" },
    ...["2027-01-02", "2027-01-01"].map(date => ({ ...newBulletinRow("신청"), id: date,
      announcementPriority: "deadline", deadlineDate: date })));
  assert.deepEqual(ids("2027-01-01", projectHomeBulletin(snapshot)), ["2027-01-01", "행사", "2027-01-02"]);
});

test("home notes use 30 Seattle dates, newest first, without changing the full list", () => {
  const { homeCommunityNotes } = appModuleLoader()("src/lib/community-home.ts");
  const times = ["2026-12-03T07:59:59Z", "2026-12-03T08:00:00Z", "bad date",
    "2027-01-02T07:59:59Z", "2027-01-02T08:00:00Z", "2026-12-24T09:00:00-08:00"];
  const notes = times.map((updatedAt, memberId) => ({ memberId, updatedAt }));
  assert.deepEqual(Array.from(homeCommunityNotes(notes, "2027-01-01"), note => note.memberId), [3, 5, 1]);
  assert.deepEqual(notes.map(note => note.updatedAt), times);
  assert.equal(homeCommunityNotes(null, "2027-01-01"), null);
  assert.equal(homeCommunityNotes(notes, "2027-04-01").length, 0);
  const summer = ["2027-06-02T06:59:59Z", "2027-06-02T07:00:00Z"].map(updatedAt => ({ updatedAt }));
  assert.deepEqual(Array.from(homeCommunityNotes(summer, "2027-07-01")), [summer[1]]);
});

test("the existing content editors invalidate the shared home after writes", () => {
  const actions = read("../src/app/actions.ts");
  assert.match(actions, /function revalidateAppData\(\)\s*\{\s*revalidatePath\("\/"\)/);
  for (const action of ["createCalendarEvent", "updateCalendarEvent", "deleteCalendarEvent", "updateMyStatusMessage", "updateMemberCustomFields"]) {
    const body = actions.split(`export async function ${action}(`)[1].split("export async function ")[0];
    assert.match(body, /revalidateAppData\(\)/, action);
  }
  const bulletin = read("../src/app/bulletin/actions.ts");
  assert.match(bulletin, /revalidatePublicBulletin\(\);\s*revalidatePath\("\/"\)/);
  const invalidation = read("../src/lib/supabase/revalidate-public-bulletin.ts");
  assert.match(invalidation, /updateTag\(bulletinEditionTag\)/);
  assert.match(invalidation, /revalidatePath\(publicBulletinPath\)/);
});

test("the birthday section shows only names and month-day dates in both languages", () => {
  for (const [locale, title, day, empty] of [
    ["ko", "이번 달 생일", "2월 29일", "이번 달에 등록된 생일이 없습니다."],
    ["en", "Birthdays this month", "February 29", "No birthdays are listed for this month."],
  ]) {
    const getModule = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
    } });
    const { translate } = getModule("src/lib/i18n.ts");
    const { DashboardBirthdays } = getModule("src/components/dashboard-birthdays.tsx");
    const render = members => load(renderToStaticMarkup(createElement(DashboardBirthdays, { data: { month: 2, members } })));
    const $ = render([{ name: "Fixture", day: 29 }, { name: "Second member", day: 29 }]);
    assert.equal($("h2").text(), title);
    assert.equal($("time").length, 1);
    assert.equal($("time").attr("datetime"), "02-29");
    assert.equal($("time span:not([aria-hidden])").text(), day);
    assert.deepEqual($("time + ul li").toArray().map(element => $(element).text()), ["Fixture", "Second member"]);
    assert.doesNotMatch($("section").text(), /2000/);
    assert.equal(render([])("p").text(), empty);
  }
});


test("Sunday worship opens inline in My community instead of linking from home", () => {
  const shortcuts = read("../src/components/member-space/navigation.tsx").split("export function OpenCheckIns")[1].split("const guestShortcuts")[0];
  assert.doesNotMatch(shortcuts, /kind=worship|mxCheckWorship/);
  const page = read("../src/components/member-space/pages.tsx");
  assert.match(page, /initialWorshipOpen=\{kind === "worship"\}/);
  assert.match(page, /<SundayWorship actor=\{actor\} initiallyExpanded=\{initialWorshipOpen\}/);
  const worship = read("../src/components/member-space/gatherings.tsx").split("export function SundayWorship")[1].split("export function Gatherings")[0];
  assert.match(worship, /<button\s+className="mx-worship-toggle"[\s\S]*?aria-controls=\{panelId\}/);
  assert.match(worship, /id=\{panelId\}[^>]*hidden=\{!expanded\}>\s*\{expanded && content\}/);
  assert.match(worship, /const confirmed = state === "confirmed"/);
  assert.match(worship, /"worship_check", \{\}, listing.reload/);
  assert.match(worship, /expanded \? 30000 : 0/);
});

test("community check-in is separate from the disclosure and has no action once confirmed", () => {
  let state = "open";
  let locale = "ko";
  const loadModule = appModuleLoader({ mocks: {
    "../language-provider": { useLanguage: () => ({ locale, t: key => key }) },
    "./common": {
      Gate: ({ viewer, children }) => children(viewer),
      usePrivate: () => ({ data: { state } }), useMutation: () => ({}),
    },
  } });
  const { SpacePage } = loadModule("src/components/member-space/pages.tsx");
  const render = kind => load(renderToStaticMarkup(createElement(SpacePage, {
    viewer: { account: "test", member: "test" }, view: "community", kind,
    overview: { today: "2026-12-27", worshipTime: "14:00", events: [
      { id: "test", date: "2026-12-30", time: "19:30", title: { ko: "기도회", en: "Prayer" }, location: { ko: "본당", en: "Chapel" } },
      ...[1, 2, 3].map(day => ({ id: "future-" + day, date: "2027-01-0" + day, title: { ko: "모임", en: "Meeting" }, allDay: true })),
    ] },
  })));
  const open = render();
  assert.equal(open('.mx-worship-toggle[aria-expanded="false"]').length, 1);
  assert.equal(open('.mx-service-lead > button.mx-primary').length, 1);
  assert.equal(open('.mx-worship-panel[hidden]').length, 1);
  assert.equal(open('.lucide-arrow-up-right').length, 0);
  assert.deepEqual(open('.mx-record-links a').map((_, a) => open(a).attr("href")).get(),
    ["/community?kind=group", "/community?kind=prayer", "/calendar", "/links"]);
  assert.match(open(".mx-agenda").text(), /기도회.*오후 7시 30분.*본당/);
  assert.equal(open(".mx-agenda li").length, 3);
  assert.deepEqual(open(".mx-agenda li > a").map((_, el) => open(el).attr("href")).get(),
    ["2026-12-30", "2027-01-01", "2027-01-02"].map(date => "/calendar?date=" + date + "#calendar-selected-date"));
  assert.equal(open(".mx-agenda").next(".p2-community-resources").length, 1);
  state = "confirmed";
  locale = "en";
  const done = render("worship");
  assert.equal(done('.mx-service-lead .mx-primary').length, 0);
  assert.equal(done('.mx-service [role="status"]').text(), "mxWorshipConfirmed");
  assert.equal(done('.mx-worship-panel a[href="/space/attendance"]').length, 1);
  assert.match(done(".mx-agenda").text(), /Prayer.*7:30 PM.*Chapel/);
  for (state of ["closed", "correction", "unavailable"]) assert.equal(render()(".mx-service-lead .mx-primary").length, 0);
});

test("only the registered community overview loads the bounded calendar and today's published time", async () => {
  let viewer = "guest", calendarReads = 0, bulletinReads = 0;
  const loadModule = appModuleLoader({ mocks: {
    "@/components/member-space/pages": { SpacePage: () => null },
    "@/lib/supabase/member-space": { spaceEnabled: true, spaceViewer: async () => viewer },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase: "viewer-client" }) },
    "@/components/public-weekly-edition": { readHomeBulletin: async () => {
      bulletinReads++;
      return { state: "ready", bulletin: { date: "2001-01-01", time: "08:00" } };
    } },
    "@/lib/supabase/data": { getHomeCalendarEvents: async (client, from, through) => {
      assert.equal(client, "viewer-client");
      assert.equal(Date.parse(through) - Date.parse(from), 29 * 86400000);
      calendarReads++;
      return [];
    } },
  } });
  const page = loadModule("src/app/community/page.tsx").default;
  const readPage = async (params = {}) => (await page({ searchParams: Promise.resolve(params) })).props.overview;
  assert.equal(await readPage(), undefined);
  viewer = "pending";
  assert.equal(await readPage(), undefined);
  viewer = { account: "test", member: "test" };
  for (const kind of ["prayer", "group"]) assert.equal(await readPage({ kind }), undefined);
  for (const key of ["session", "prayer", "attendance"]) assert.equal(await readPage({ [key]: "00000000-0000-4000-8000-000000000001" }), undefined);
  assert.equal((await readPage()).worshipTime, undefined);
  assert.equal(calendarReads, 1);
  assert.equal(bulletinReads, 1);
});

test("the weekly lead follows live priority and linked upcoming dates without exporting bodies or private fields",()=>{
  const getModule=appModuleLoader({globals:{crypto:globalThis.crypto}});
  const {emptyBulletinContent,newBulletinRow}=getModule("src/lib/bulletin-content.ts");
  const {projectHomeBulletin,homeAnnouncements}=getModule("src/lib/community-home.ts");
  const content=emptyBulletinContent();
  const day="2026-12-27";
  const data={event_date:day,published:true,content};
  const row=(id,title,fields={})=>({...newBulletinRow(title),id,body:"Private marker",...fields});
  const announcements=content.sections.find(s=>s.title==="광고");
  const calendar=content.sections.find(s=>s.title==="캘린더");
  announcements.rows=[
    row("linked","겨울 수련회"),row("text","새벽기도",{body:"1월 7일 본당"}),
    row("ended","지난 행사",{body:"12월 28일"}),
    row("expired","지난 마감",{announcementPriority:"deadline",deadlineDate:"2026-12-30"}),
    row("later","봄 행사",{body:"3월 13일"}),row("soon","봉사자 모집",{announcementPriority:"deadline",deadlineDate:"2027-01-01"}),
    row("cancel","모임 취소",{body:"1월 4일 모임은 취소되었어요."}),
  ];
  calendar.rows=["2027-01-04","2027-01-03"].map((date,i)=>row("cal"+i,"겨울 수련회",{
    schedule:{date,time:"15:30",allDay:false,sourceId:"linked"},
  }));
  const stories=()=>homeAnnouncements(projectHomeBulletin(data),"2026-12-31");
  assert.deepEqual(Array.from(stories(),item=>item.id),["soon","linked","text"]);
  assert.equal(stories()[1].theme,"trip");
  assert.equal(stories()[1].eventDate,"2027-01-03");
  assert.equal(stories()[1].time,"15:30");
  assert.doesNotMatch(JSON.stringify(stories()),/Private marker|본당/);
  announcements.visible=false;
  assert.equal(stories().length,0);
  announcements.visible=true;
  data.published=false;
  assert.equal(stories().length,0);
});
