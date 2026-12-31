import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const mondays = ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"];
function calendar(today, dates = mondays, locale = "ko") {
  const turns = dates.map((day, i) => ({ day, pos: i % 2 + 1 }));
  const list = {
    kind: "qt", mine: 1, turns, next: dates[0], canRequest: true, requests: [], pair: [],
    people: [{ name: "Alpha" }, { name: "Beta" }],
  };
  const actual = appModuleLoader()("src/lib/rotations.ts");
  const app = appModuleLoader({ mocks: {
    "./rotations.module.css": { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
    "@/lib/rotations": { ...actual, useRotations: () => ({ today, lists: [list], setup: [] }) },
    "../language-provider": { useLanguage: () => ({ locale, t: key => key }) },
    "../collection-heading": { CollectionHeading: () => null },
  } });
  const { Rotations } = app("src/components/member-space/rotations.tsx");
  return load(renderToStaticMarkup(createElement(Rotations)));
}

test("QT calendar spans Monday through Saturday in both months without duplicating Sundays or names", () => {
  for (const today of ["2026-12-31", "2027-01-02"]) {
    const $ = calendar(today);
    const first = $('.month [data-week="true"]').first();
    assert.deepEqual(first.find("time").map((_, el) => $(el).attr("datetime")).get(),
      ["2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02"]);
    assert.equal(first.find("span").text(), "Alpha · 나");
    assert.equal(first.find("time[aria-current=date]").attr("datetime"), today);
    assert.equal(first.is("button"), false);
    const dates = $(".month time").map((_, el) => $(el).attr("datetime")).get();
    assert.equal(new Set(dates).size, dates.length);
    assert.equal(dates.filter(d => d.startsWith(today.slice(0,7))).length, 31);
    for (const el of $('.month [data-week="true"] time').toArray()) {
      assert.notEqual(new Date($(el).attr("datetime")).getUTCDay(), 0);
    }
  }
});

test("a future week is one exchange target, with both endpoints announced", () => {
  const $ = calendar("2027-01-03", mondays, "en");
  const week = $('.month button:has(time[datetime="2027-01-09"])');
  assert.equal(week.length, 1);
  assert.equal(week.find("time").length, 6);
  assert.match(week.attr("aria-label"), /Request change .*Jan 4.*Jan 9.*Beta/);
  assert.equal($('.month time[aria-current=date]').parent().attr("data-turn"), "false");
});

test("the last turn extends the calendar into the following month without inventing more turns", () => {
  const $ = calendar("2026-12-31", mondays.slice(0,1));
  assert.equal($('button[aria-label="다음 달"]').is(":disabled"), false);
  assert.equal($('.month [data-week="true"]').length, 1);
  const other = calendar("2027-01-06", ["2027-01-06", "2027-01-13"]);
  assert.equal(other('.month [data-week="true"]').length, 0);
  assert.equal(other('.month [data-turn="true"] time').length, 2);
});
