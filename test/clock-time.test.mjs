import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const app = appModuleLoader();
const { formatClockTime } = app("src/lib/clock-time.ts");

test("schedule times distinguish noon, midnight and single-digit minutes without shifting the date", () => {
  for (const [value, ko, en] of [
    ["00:00", "오전 12시", "12 AM"], ["00:05", "오전 12시 5분", "12:05 AM"],
    ["09:30", "오전 9시 30분", "9:30 AM"], ["12:00", "오후 12시", "12 PM"],
    ["12:05", "오후 12시 5분", "12:05 PM"], ["14:00", "오후 2시", "2 PM"],
    ["23:59", "오후 11시 59분", "11:59 PM"],
  ]) {
    assert.equal(formatClockTime(value, "ko"), ko);
    assert.equal(formatClockTime(value, "en"), en);
  }
  for (const value of ["", "24:00", "08:60", "요한복음 13:34", "TBD"]) assert.equal(formatClockTime(value, "ko"), value);
  assert.equal(formatClockTime(undefined, "en"), "");
});

test("bulletin calendar distinguishes scheduled, all-day and unconfirmed times and keeps free text intact", () => {
  const date = "2026-12-06";
  const rows = ["19:30", "", ""].map((time, index) => ({
    id: String(index), title: "모임", body: "요한복음 13:34", url: "", image: "", person: "", standing: false,
    schedule: { date, time, allDay: index === 1, sourceId: "" },
  }));
  const { BulletinCalendar } = appModuleLoader({ mocks: {
    "./language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
  } })("src/components/bulletin-calendar.tsx");
  const $ = load(renderToStaticMarkup(createElement(BulletinCalendar, { date, rows })));
  const events = $("#bulletin-calendar-details article");
  assert.deepEqual(events.map((_, el) => $(el).find("p").first().text()).get(),
    ["sermonAllDay", "오후 7시 30분", "sermonUnknownTime"]);
  assert.equal(events.first().find("p").last().text(), "요한복음 13:34");
});

test("cue sheet localizes the range, prep instructions and starts while retaining seconds and elapsed durations", () => {
  for (const locale of ["ko", "en"]) {
    const { translate } = app("src/lib/i18n.ts");
    const get = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
      "next/link": ({ children }) => createElement("span", null, children),
      "./actions": {}, "@/components/prayer-prep-link": {},
    } });
    const { CueSheet } = get("src/app/worship/cue/cue-sheet.tsx");
    const day = "2026-12-27";
    const $ = load(renderToStaticMarkup(createElement(CueSheet, {
      initial: { day, current: day, time: "14:00", canAds: true },
    })));
    const ko = locale === "ko";
    assert.ok($("body").text().includes(ko ? "오후 1:50 – 오후 3:20" : "1:50 PM – 3:20 PM"));
    assert.match($("ol > li").first().text(), ko ? /오후 1:55.*오후 1:59/ : /1:55 PM.*1:59 PM/);
    assert.equal($('time[datetime="14:00:30"]').text(), ko ? "오후 2:00:30" : "2:00:30 PM");
    assert.equal($('time[datetime="14:00:00"] + small').text(), "00:30");
  }
});
