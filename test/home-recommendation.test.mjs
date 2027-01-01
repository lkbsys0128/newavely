import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const app = appModuleLoader({ globals: { crypto: globalThis.crypto } });
const { homeRecommendation } = app("src/lib/home-recommendation.ts");
const { dailyPostcard } = app("src/lib/daily-postcard.ts");
const { pacificCalendarToday } = app("src/lib/bulletin-calendar.ts");
const source = { date: "2026-12-27", sharing: true, songs: true, apply: true, reflect: true };

test("each Seattle date has one localized postcard, even before the anchor or on leap day", () => {
  const sequence = ["greeting", "thanks", "prayer", "rest", "word", "care"];
  for (const offset of [-367, -1, 0, 1, 365, 424, 425]) {
    const themes = new Set();
    for (let i = offset; i < offset + 6; i++) {
      const day = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const card = dailyPostcard(day);
      assert.equal(card.id, sequence[((i % 6) + 6) % 6]);
      assert.equal(card.id, dailyPostcard(day).id);
      assert.ok(card.ko.question.includes("\n") && card.en.question.endsWith("?"));
      assert.ok(statSync("public/newave/postcards/" + card.id + ".webp").size < 20000);
      themes.add(card.id);
    }
    assert.equal(themes.size, 6);
  }
  for (const invalid of ["", "2027-02-29", "2027-01-01T00:00:00Z"]) assert.equal(dailyPostcard(invalid), null);
});

test("midnight switches cards once across both short and long Seattle days", () => {
  const card = time => dailyPostcard(pacificCalendarToday(new Date(time))).id;
  for (const [start, end] of [["2027-03-14T08:00:00Z", "2027-03-15T07:00:00Z"],
    ["2027-11-07T07:00:00Z", "2027-11-08T08:00:00Z"]]) {
    assert.notEqual(card(Date.parse(start) - 1), card(start));
    assert.equal(card(start), card(Date.parse(end) - 1));
    assert.notEqual(card(start), card(end));
  }
});

test("one suggestion follows Seattle calendar days, including year and daylight saving boundaries", () => {
  for (const [date, kind, href] of [
    ["2026-12-27", "worship", "/community?kind=worship"],
    ["2026-12-28", "word", "/bulletin#sharing"],
    ["2026-12-29", "songs", "/bulletin#songs"],
    ["2026-12-30", "prayer", "/prayer"],
    ["2026-12-31", "apply", "/bulletin#apply"],
    ["2027-01-01", "reflect", "/bulletin#sharing"],
    ["2027-01-02", "songs", "/bulletin#songs"],
  ]) {
    assert.deepEqual({ ...homeRecommendation(date, source, true) }, { kind, href });
  }
  for (const [date, midnight] of [["2027-03-14", "2027-03-15T07:00:00Z"], ["2027-11-07", "2027-11-08T08:00:00Z"]]) {
    const at = time => homeRecommendation(pacificCalendarToday(new Date(time)), { ...source, date }, true);
    assert.equal(at(Date.parse(midnight) - 1).kind, "worship");
    assert.equal(at(midnight).kind, "word");
  }
});

test("no stale, future, empty or disabled destinations and no meeting inferred from a bulletin", () => {
  for (const date of ["2026-12-28", "2026-12-29", "2026-12-31", "2027-01-01", "2027-01-02"]) {
    for (const input of [null, { ...source, date: "2026-12-20" }, { ...source, date: "2027-01-03" },
      { date: source.date, sharing: false, songs: false, apply: false, reflect: false }]) {
      assert.equal(homeRecommendation(date, input, true), null);
    }
  }
  assert.equal(homeRecommendation("2026-12-27", source, false), null);
  assert.equal(homeRecommendation("2026-12-31", source, false).href, "/bulletin#apply");
  assert.equal(homeRecommendation("2026-12-30", null, false).href, "/prayer");
  assert.equal(homeRecommendation("2026-12-32", source, true), null);
});

test("home eligibility is a public projection of reader-visible content, never copied text", () => {
  const { projectHomeBulletin } = app("src/lib/community-home.ts");
  const { emptyBulletinContent, newBulletinRow } = app("src/lib/bulletin-content.ts");
  const content = emptyBulletinContent();
  const snapshot = { published: true, event_date: source.date, content };
  const worship = content.sections.find(section => section.title === "예배 순서");
  const notes = content.sections.find(section => section.title === "말씀노트");
  worship.rows.find(row => row.title === "경배와 찬양").body = "song marker";
  notes.rows.push({ ...newBulletinRow("묵상하기"), body: "reflection marker" },
    { ...newBulletinRow("적용하기"), body: "prompt marker" });
  const draft = structuredClone(content);
  const project = () => projectHomeBulletin({ ...snapshot, draft_content: draft });
  assert.deepEqual({ ...project().recommendation }, source);
  assert.doesNotMatch(JSON.stringify(project()), /marker/);
  worship.rows.find(row => row.title === "경배와 찬양").body = "";
  worship.rows.find(row => row.title === "파송 찬양").body = "sending song marker";
  assert.equal(project().recommendation.songs, true);
  assert.doesNotMatch(JSON.stringify(project()), /marker/);
  assert.equal(projectHomeBulletin({ ...snapshot, published: false }), null);
  assert.equal(projectHomeBulletin({ ...snapshot, content: null, draft_content: draft }).recommendation, null);
  worship.visible = false;
  notes.visible = false;
  const hidden = { date: source.date, sharing: false, songs: false, apply: false, reflect: false };
  assert.deepEqual({ ...project().recommendation }, hidden);
  notes.visible = true;
  notes.rows = [{ ...newBulletinRow("English Sermon"), url: "https://example.com/", body: "link marker" },
    { ...newBulletinRow("적용하기"), body: "  " }];
  assert.deepEqual({ ...project().recommendation }, hidden);
});

test("one optional postcard beside the bulletin keeps the weekly link inside the dialog", () => {
  let locale = "ko";
  const read = appModuleLoader({ mocks: {
    "@/components/page-help-button": { TitleHelp: () => null },
    "@/components/seasonal-greeting": { SeasonalGreeting: ({ children }) => children },
    "@/components/dashboard-birthdays": { DashboardBirthdays: () => null },
    "@/components/member-status-board": { MemberStatusBoard: () => null },
    "@/components/member-space/navigation": { HomeScreenInstallGuide: () => createElement("div", { id: "install-test" }) },
    "@/lib/rotations": { useRotations: () => null },
    "next/navigation": { usePathname: () => "/", useRouter: () => ({}) },
    "@/components/language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
  } });
  const { translate } = read("src/lib/i18n.ts");
  const { CommunityHome } = read("src/components/community-home.tsx");
  const title = { ko: "예배", en: "Worship" };
  const render = props => load(renderToStaticMarkup(createElement(CommunityHome, {
    widgets: { memberId: "fixture", teams: [] }, today: "2026-12-31", edition: { date: source.date, title },
    recommendationSource: source, editionState: "ready", notes: [], events: [], birthdays: null,
    announcements: [{ id: "a", title, theme: "trip", status: "important" }], showCommunity: true, ...props,
  })));
  for (locale of ["ko", "en"]) {
    const $ = render({});
    const items = $('button[data-postcard], main a[href="/bulletin"], #install-test, main a[href="/bulletin#news"], #home-agenda-title');
    assert.deepEqual(items.map((_, el) => $(el).attr("id") || $(el).attr("href") || $(el).attr("data-postcard")).get(),
      ["/bulletin", "care", "/bulletin#news", "home-agenda-title", "install-test"]);
    const pair = $('[data-home-pair="true"]');
    assert.equal(pair.children().length, 2);
    assert.equal(pair.children().first().find('a[href="/bulletin"]').length, 1);
    assert.equal(pair.children().last().find("button[data-postcard]").length, 1);
    const postcard = dailyPostcard("2026-12-31");
    const button = $("button[data-postcard]");
    assert.equal(button.length, 1);
    assert.equal(button.attr("data-postcard"), postcard.id);
    assert.equal(button.find("strong").text(), postcard[locale].question);
    const panel = $("dialog").filter((_, el) => $(el).attr("id") === button.attr("aria-controls"));
    assert.equal(panel.find("textarea").attr("autocomplete"), "off");
    assert.equal(panel.find("textarea").text(), "");
    assert.equal(panel.find('a[href="/bulletin#apply"] strong').text(), translate(locale, "homeRecommendationApply"));
    assert.equal($("#home-options button[aria-pressed=true] span").filter((_, el) =>
      $(el).text() === translate(locale, "homeRecommendation")).length, 1);
    assert.equal(render({ showCommunity: false })('a[href="/bulletin#apply"]').length, 1);
    const empty = render({ today: "2027-01-01", edition: null, recommendationSource: null, showCommunity: false });
    assert.equal(empty('button[data-postcard="greeting"]').length, 1);
    assert.equal(empty("dialog a").length, 0);
    const greeting = empty("button[data-postcard]").attr("aria-controls");
    const copy = empty("dialog").filter((_, el) => empty(el).attr("id") === greeting).find("button:disabled");
    assert.equal(copy.text(), translate(locale, "homeGreetingCopy"));
    assert.equal(panel.text().includes(translate(locale, "homeGreetingCopy")), false);
  }
});

test("bilingual starters and an explicit copy action are limited to greetings and gratitude", () => {
  for (const locale of ["ko", "en"]) {
    const app = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => key }) },
    } });
    const { DailyPostcard } = app("src/components/postcards/daily-postcard.tsx");
    for (let i = 1; i <= 6; i++) {
      const today = "2027-01-0" + i;
      const card = dailyPostcard(today);
      const $ = load(renderToStaticMarkup(createElement(DailyPostcard, { today })));
      const enabled = ["greeting", "thanks"].includes(card.id);
      assert.equal($("dialog [data-starter]").length, enabled ? 3 : 0);
      assert.equal($("dialog [data-copy-note]:disabled").length, enabled ? 1 : 0);
      assert.equal($("dialog [data-apply-starter], [data-starter][aria-pressed=true]").length, 0);
      assert.equal($("dialog textarea").text(), "");
      if (!enabled) continue;
      const starters = card[locale].starters;
      assert.equal(new Set(starters.map(item => item.text)).size, 3);
      assert.equal(new Set(starters.map(item => item.label)).size, 3);
      for (const [index, item] of starters.entries()) {
        assert.equal($("[data-starter]").eq(index).text(), item.label);
        assert.equal(/[가-힣]/.test(item.text), locale === "ko");
        assert.ok(item.text.trim());
        assert.ok(!$("dialog").text().includes(item.text));
      }
    }
  }
});
