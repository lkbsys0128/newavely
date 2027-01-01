import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const actor = { account: "private-account", member: "private-member" };
const trigger = "button[data-open-group-prayer]";
const render = node => load(renderToStaticMarkup(node));
const HomeGroupPrayer = () => assert.fail("A closed postcard must not mount the private reader");

function fixture({ enabled = true, visible = true } = {}) {
  let request;
  let checks;
  const app = appModuleLoader({ mocks: {
    "@/components/app-page-gate": { AppPageGate: () => null },
    "@/components/member-space/group-prayer-moment": { HomeGroupPrayer },
    "@/components/public-weekly-edition": { readHomeBulletin: async () => ({ bulletin: null, state: "empty" }) },
    "@/lib/app-page-data": { getHomePageData: async () => ({ today: request.today, status: request.status }) },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: { id: request.account ?? actor.account } }) },
    "@/lib/community-home": { homeAnnouncements: () => [], homeUpcomingEvents: () => [] },
    "@/lib/supabase/home-widgets": { getHomeWidgets: async () => ({ memberId: request.memberId, teams: [] }) },
    "@/lib/supabase/member-space": {
      spaceEnabled: enabled,
      spaceViewer: async () => {
        checks++;
        if (request.viewer instanceof Error) throw request.viewer;
        return request.viewer;
      },
    },
    "@/components/home-widgets": {
      useHomeWidgets: () => ({ visible: id => id === "recommendation" && visible }),
      WidgetSettings: () => null, MinistryWidgets: () => null,
    },
    "@/components/seasonal-greeting": { SeasonalGreeting: ({ children }) => children },
    "@/components/page-help-button": { TitleHelp: () => null },
    "@/components/member-space/navigation": { HomeScreenInstallGuide: () => null },
    "@/components/dashboard-birthdays": { DashboardBirthdays: () => null },
    "@/components/member-status-board": { MemberStatusBoard: () => null },
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "next/navigation": { useRouter: () => ({}) },
  } });
  const HomePage = app("src/app/page.tsx").default;
  return {
    DailyPostcard: app("src/components/postcards/daily-postcard.tsx").DailyPostcard,
    async home(overrides) {
      checks = 0;
      request = { today: "2027-01-03", status: "member-home", memberId: actor.member, viewer: actor, ...overrides };
      const page = await HomePage();
      return { page, checks, $: render(page) };
    },
  };
}

test("only the matching registered viewer gets a reader slot, without mounting it during SSR", async () => {
  const { home } = fixture();
  const { page, checks, $ } = await home();
  assert.equal(checks, 1);
  assert.equal(page.props.prayerReader.type, HomeGroupPrayer);
  assert.deepEqual(page.props.prayerReader.props.actor, actor);
  assert.equal($("dialog").find(trigger).length, 1);
  assert.equal($(trigger).attr("type"), "button");
  assert.equal($('dialog a[href="/community?kind=worship"]').length, 1);
  assert.equal($("dialog input, dialog textarea").length, 2);
  assert.doesNotMatch($.html(), /private-account|private-member|group_prayers/);
  for (const overrides of [
    { viewer: "guest" }, { viewer: "pending" }, { viewer: { ...actor, member: "other" } },
    { viewer: { ...actor, account: "other" } },
    { memberId: undefined }, { viewer: new Error("unavailable") },
  ]) {
    const denied = await home(overrides);
    assert.equal(denied.checks, 1);
    assert.ok(!denied.page.props.prayerReader);
    assert.equal(denied.$(trigger).length, 0);
    assert.equal(denied.$("dialog textarea").length, 1);
  }
});

test("home refresh keeps the same user's new-day draft when a reader becomes available", async () => {
  const { home, DailyPostcard } = fixture();
  const { page } = await home();
  for (const today of ["2027-01-02", "2027-01-04"]) {
    assert.equal((await home({ today })).page.key, page.key);
  }
  assert.notEqual((await home({ account: "other" })).page.key, page.key);
  assert.notEqual((await home({ memberId: "other" })).page.key, page.key);
  const key = (today, prayerReader) => DailyPostcard({ today, prayerReader }).key;
  assert.equal(key("2027-01-03"), key("2027-01-03", page.props.prayerReader));
  assert.notEqual(key("2027-01-03"), key("2027-01-04"));
});

test("ineligible home routes and non-intercession days skip the viewer check", async () => {
  const { home } = fixture();
  for (const status of ["auth", "onboarding", "setup"]) {
    const result = await home({ status });
    assert.equal(result.checks, 0);
    assert.equal(result.$(trigger).length, 0);
  }
  const disabled = await fixture({ enabled: false }).home();
  assert.equal(disabled.checks, 0);
  assert.equal(disabled.$(trigger).length, 0);
  for (const day of [1, 2, 4, 5, 6]) {
    const { checks, $ } = await home({ today: "2027-01-0" + day });
    assert.equal(checks, 0);
    assert.equal($(trigger).length, 0);
    if (day === 6) assert.equal($('dialog a[href="/prayer"]').length, 1);
  }
});

test("hidden widgets, disabled community and demo homes do not expose the reader trigger", async () => {
  const { $ } = await fixture({ visible: false }).home();
  assert.equal($("button[data-postcard]").length, 0);
  assert.equal($(trigger).length, 0);
  const { page: enabled } = await fixture().home();
  for (const props of [{ showCommunity: false }, { prayerReader: undefined }]) {
    const result = render(createElement(enabled.type, { ...enabled.props, ...props }));
    assert.equal(result('button[data-postcard="prayer"]').length, 1);
    assert.equal(result(trigger).length, 0);
  }
});

test("only intercession postcards offer the reader alongside the draft fields and weekly action", () => {
  const { DailyPostcard } = fixture();
  for (let day = 1; day <= 9; day++) {
    const today = "2027-01-0" + day;
    const $ = render(createElement(DailyPostcard, { today, prayerReader: createElement(HomeGroupPrayer) },
      createElement("a", { href: "/weekly" }, "Weekly action")));
    assert.equal($(trigger).length, day === 3 || day === 9 ? 1 : 0, today);
    assert.equal($("dialog textarea").length, 1);
    assert.equal($('dialog a[href="/weekly"]').length, 1);
  }
});

test("the home reader checks the session boundary before mounting the private group read", () => {
  let allowed = false;
  const reads = [];
  const app = appModuleLoader({ mocks: {
    "./common": {
      PrivateBoundary({ actor: current, children }) {
        assert.equal(current, actor);
        return allowed ? children : null;
      },
      usePrivate(current, operation) {
        reads.push([current, operation]);
        return { refreshing: true, reload: () => {} };
      },
      Status: () => null,
    },
    "./group-prayer-reader": {},
  } });
  const { HomeGroupPrayer: Reader } = app("src/components/member-space/group-prayer-moment.tsx");
  render(createElement(Reader, { actor }));
  assert.deepEqual(reads, []);
  allowed = true;
  render(createElement(Reader, { actor }));
  assert.deepEqual(reads, [[actor, "group_prayers"]]);
});
