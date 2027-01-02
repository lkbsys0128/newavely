import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const noop = () => null;
const renderHome = ({ enabled = true, edition = { date: "2027-01-03", title: { ko: "새해 첫 예배", en: "New Year service" } } } = {}) => {
  const loadModule = appModuleLoader({ mocks: {
    "next/link": { __esModule: true, default: ({ href, children, className }) => React.createElement("a", { href, className }, children) },
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "@/components/page-help-button": { TitleHelp: noop },
    "@/components/seasonal-greeting": { SeasonalGreeting: ({ children }) => children },
    "@/components/year-end-banner": { YearEndBanner: noop },
    "@/components/use-home-day-refresh": { useHomeDayRefresh: noop },
    "@/components/home-widgets": {
      useHomeWidgets: () => ({ visible: id => id === "recommendation" && enabled, activeTeams: [], activeRotations: [], activeAttendance: null }),
      MinistryWidgets: noop, WidgetSettings: noop,
    },
    "@/components/dashboard-birthdays": { DashboardBirthdays: noop },
    "@/components/member-status-board": { MemberStatusBoard: noop },
    "@/components/member-space/navigation": { HomeScreenInstallGuide: noop },
    "./weekly-wave": { WeeklyWave: noop },
    "./home-recommendation": { HomeRecommendation: noop },
    "./postcards/daily-postcard": { DailyPostcard: ({ children }) => React.createElement("button", { "data-postcard": "greeting" }, children, "오늘의 제안") },
  } });
  const { CommunityHome } = loadModule("src/components/community-home.tsx");
  return load(renderToStaticMarkup(React.createElement(CommunityHome, {
    today: "2027-01-01", edition, editionState: edition ? "ready" : "empty",
    widgets: { memberId: "test", teams: [], workShortcuts: { items: [], prioritized: false } }, events: [], announcements: [], notes: [], birthdays: null, showCommunity: false,
  })));
};

test("bulletin and postcard are peers in reading order; disabling the postcard keeps the bulletin", () => {
  const page = renderHome();
  const pair = page('[data-home-pair="true"]');
  assert.equal(pair.children().length, 2);
  assert.equal(pair.children().first().find('a[href="/bulletin"]').length, 1);
  assert.equal(pair.children().last().is("button[data-postcard]"), true);
  assert.equal(page('main[data-has-postcard="true"]').length, 1);

  const hidden = renderHome({ enabled: false });
  const single = hidden('[data-home-pair="false"]');
  assert.equal(single.children().length, 1);
  assert.equal(single.find('a[href="/bulletin"]').length, 1);
  assert.equal(hidden("[data-postcard]").length, 0);
  assert.equal(hidden("main[data-has-postcard]").length, 0);

  const empty = renderHome({ edition: null });
  assert.equal(empty('[data-home-pair="true"] a[href="/bulletin"]').length, 1);
  assert.equal(empty('[data-home-pair="true"] [data-postcard]').length, 1);
});

test("member home uses two equal content columns and sharp widget radii with a narrow fallback", () => {
  const css = readFileSync("src/components/community-home.module.css", "utf8");
  assert.match(css, /--widget-radius: 2px;/);
  assert.match(css, /\.overviewPair\[data-home-pair="true"\]\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@container \(max-width: 19rem\)\s*\{\s*\.overviewPair\[data-home-pair="true"\]\s*\{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /data-text-size="large"[^\n]*\.overviewPair/);
});
