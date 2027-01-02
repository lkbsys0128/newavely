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
  let progressReads;
  const app = appModuleLoader({ mocks: {
    "@/components/app-page-gate": { AppPageGate: () => null },
    "@/components/member-space/group-prayer-moment": { HomeGroupPrayer },
    "@/components/public-weekly-edition": { readHomeBulletin: async () => ({ bulletin: null, state: "empty" }) },
    "@/lib/app-page-data": { getHomePageData: async () => ({ today: request.today, status: request.status }) },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({
      user: request.account === null ? null : { id: request.account ?? actor.account },
      supabase: {
        rpc(name, args) {
          progressReads.push([name, { ...args }]);
          return { async abortSignal(signal) {
            if (request.progress instanceof Error) throw request.progress;
            return { data: request.progress, error: request.progressError || signal.aborted };
          } };
        },
      },
    }) },
    "@/lib/community-home": { homeAnnouncements: () => [], homeUpcomingEvents: () => [] },
    "@/lib/supabase/home-widgets": { getHomeWidgets: async () => ({ memberId: request.memberId, teams: [], attendance: null, workShortcuts: { items: [], prioritized: false } }) },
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
      progressReads = [];
      request = { today: "2027-01-03", status: "member-home", memberId: actor.member, viewer: actor, ...overrides };
      const page = await HomePage();
      return { page, checks, progressReads, $: render(page) };
    },
  };
}

test("the first home render shows only the signed-in Seattle week, before opening the postcard", async () => {
  const { home } = fixture();
  const today = "2027-01-05"; // Tuesday
  const { $, page, progressReads } = await home({ today, progress: { opened: 0, marks: 5, garden: 2, stage: 4, seed: "cherry", body: "secret" } });
  assert.deepEqual(progressReads, [["my_postcard_challenge", {
    expected_account: actor.account, expected_member: actor.member, p_day: today, p_done: null,
  }]]);
  assert.deepEqual({ ...page.props.challengeProgress }, { opened: 0, marks: 5, garden: 2, stage: 4, seed: "cherry" });
  assert.equal($('button[data-postcard][data-completed=true] [data-growth="4"]').length, 1);
  assert.match($("button[data-postcard]").text(), /challengeDone/);
  assert.doesNotMatch($.html(), /secret|private-member|private-account/);
  assert.equal($("dialog[open]").length, 0);
  const tomorrow = await home({ today: "2027-01-06", progress: { opened: 0, marks: 5, garden: 2, stage: 4, seed: "cherry" } });
  assert.equal(tomorrow.$('button[data-completed=false] [data-growth="4"]').length, 1);
  const full = await home({ today: "2027-01-09", progress: { opened: 0, marks: 127, garden: 3, stage: 5, seed: "cherry" } });
  assert.equal(full.$('button[data-completed=true] [data-growth="5"]').length, 1);
  const reset = await home({ today: "2027-01-10", progress: { opened: 1, marks: 0, garden: 3, stage: 5, seed: "cherry" } });
  assert.equal(reset.page.props.challengeProgress.opened, 1);
  assert.equal(reset.$('button[data-completed=false] [data-growth="5"][data-species="cherry"]').length, 1);
  const other = await home({ today, account: "new", memberId: "new-member", progress: { opened: 0, marks: 0, garden: 0, stage: 0, seed: null } });
  assert.equal(other.progressReads[0][1].expected_account, "new");
  assert.equal(other.progressReads[0][1].expected_member, "new-member");
  assert.equal(other.$("button[data-completed=true]").length, 0);
});

test("before SQL 170 the original postcard stays usable without offering private writes", async () => {
  const { home } = fixture();
  for (const code of ["PGRST202", "42883"]) {
    const { page, $, progressReads } = await home({ progressError: { code } });
    assert.equal(progressReads.length, 1);
    assert.equal(page.props.challengeActor, undefined);
    assert.equal(page.props.challengeProgress, undefined);
    assert.equal($("button[data-postcard]").length, 1);
    assert.doesNotMatch($("button[data-postcard]").text(), /momentStart|challengeDone/);
  }
  const { page } = await home({ progress: { opened: 0, marks: 0, garden: 0, stage: 0, seed: null } });
  assert.equal(page.props.challengeActor.member, actor.member);
});

test("a failed or ineligible progress read never mislabels the home or loads notes", async () => {
  const { home } = fixture();
  for (const args of [{ status: "auth" }, { status: "onboarding" }, { memberId: undefined }, { account: null }]) {
    assert.deepEqual((await home(args)).progressReads, []);
  }
  assert.deepEqual((await fixture({ enabled: false }).home()).progressReads, []);
  for (const progress of [new Error("timeout"), { error: "changed" }, { opened: 32, marks: 1, garden: 1, stage: 5, seed: "star" }, { opened: 0, marks: 129, garden: 1, stage: 1, seed: "star" },
    { opened: 0, marks: 1, garden: -1, stage: 1, seed: "star" }, { opened: 0, marks: "1", garden: 1, stage: 1, seed: "star" }, { opened: 0, marks: 1, garden: 0, stage: 26, seed: "star" }, { opened: 0, marks: 1, garden: 0, stage: 1, seed: "other" }]) {
    const { page, $ } = await home({ progress });
    assert.equal(page.props.challengeProgress, undefined);
    assert.equal($("button[data-postcard][data-completed=false]").length, 1);
    assert.equal($("button[data-postcard] [data-sprout]").length, 0);
  }
  assert.equal((await home({ progress: { opened: 0, marks: 1, garden: 0, stage: 1, seed: "star" }, progressError: true })).page.props.challengeProgress, undefined);
});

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
