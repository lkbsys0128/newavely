import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const { resolveSeasonalScene, seasonalBootstrapScript } = loadTsModule("../src/lib/seasonal-theme.ts");

test("first paint and active page agree at Seattle midnight on each campaign day", () => {
  for (const [instant, expected] of [
    ["2026-12-29T07:59:59Z", "none"],
    ["2026-12-29T08:00:00Z", "eve"],
    ["2026-12-30T08:00:00Z", "eve"],
    ["2026-12-31T07:59:59Z", "eve"],
    ["2026-12-31T08:00:00Z", "eve"],
    ["2027-01-01T07:59:59Z", "eve"],
    ["2027-01-01T08:00:00Z", "dawn"],
    ["2027-01-02T07:59:59Z", "dawn"],
    ["2027-01-02T08:00:00Z", "dawn"],
    ["2027-02-01T07:59:59Z", "dawn"],
    ["2027-02-01T08:00:00Z", "none"],
    ["2027-12-29T07:59:59Z", "none"],
    ["2027-12-29T08:00:00Z", "eve"],
    ["2027-12-31T08:00:00Z", "eve"],
    ["2028-01-01T08:00:00Z", "dawn"],
    ["2028-01-02T08:00:00Z", "dawn"],
  ]) {
    for (const preference of ["auto", "on", "off"]) {
      const scene = resolveSeasonalScene(new Date(instant), preference);
      assert.equal(scene.newYear, preference === "off" ? "none" : expected, instant);
      assert.equal(scene.holidayScheme, scene.seattleDate === "2027-01-01" ? "light" : "none", instant);
      const dataset = {};
      vm.runInNewContext(seasonalBootstrapScript(preference), {
        document: { documentElement: { dataset } }, Intl,
        Date: class extends Date { constructor() { super(instant); } },
      });
      assert.deepEqual(dataset, { ...scene });
    }
  }
});

test("the member date follows Seattle midnight within the year-end period", () => {
  for (const preference of ["auto", "off"]) {
    const before = resolveSeasonalScene(new Date("2026-12-30T07:59:59Z"), preference);
    const after = resolveSeasonalScene(new Date("2026-12-30T08:00:00Z"), preference);
    assert.equal(before.seattleDate, "2026-12-29");
    assert.equal(after.seattleDate, "2026-12-30");
    assert.equal(before.newYear, after.newYear);
  }
});

test("a personal opt-out or a sermon reader suppresses the greeting from first paint", () => {
  for (const [pathname, personal] of [["/", "off"], ["/bulletin/sermon/2026-12-31", "on"]]) {
    const dataset = {};
    vm.runInNewContext(seasonalBootstrapScript("on"), {
      document: { documentElement: { dataset } }, Intl, location: { pathname },
      Date: class extends Date { constructor() { super("2026-12-31T12:00Z"); } },
      localStorage: { getItem: () => personal },
    });
    assert.deepEqual(dataset, { season: "none", newYear: "none", holidayScheme: "none", seattleDate: "2026-12-31" });
  }
});

test("the bilingual greeting omits dates and stays out of other guest sign-in gates", () => {
  let pathname = "/";
  let locale = "ko";
  const { SeasonalGreeting } = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => pathname },
    "@/components/language-provider": { useLanguage: () => ({ locale }) },
  } })("src/components/seasonal-greeting.tsx");
  const render = () => renderToStaticMarkup(createElement(SeasonalGreeting));
  for (const [lang, eve, dawn] of [["ko", "사무엘상 7장 12절", "이사야 43장 19절"], ["en", "1 Samuel 7:12", "Isaiah 43:19"]]) {
    locale = lang;
    const $ = load(render());
    assert.equal($("time").length, 0);
    assert.doesNotMatch($("body").text(), /2026|2027/);
    const christmas = lang === "ko" ? "누가복음 2장 11절" : "Luke 2:11";
    const easter = lang === "ko" ? "마태복음 28장 6절" : "Matthew 28:6";
    assert.equal($("[data-month]").length, 10);
    for (let month = 2; month <= 11; month++) {
      const card = $('[data-month="' + String(month).padStart(2, "0") + '"]');
      assert.ok(card.find("strong").text().trim());
      assert.match(card.find("span").text(), lang === "ko" ? /절$/ : /[0-9]:[0-9]/);
    }
    assert.deepEqual($("span").filter((_, el) => !$(el).closest("[data-month]").length).map((_, el) => $(el).text()).get(), [christmas, easter, eve, dawn]);
  }
  pathname = "/members";
  assert.equal(render(), "");
});

test("preview links only pin the two approved scenes on the preview home", () => {
  for (const [enabled, pathname, search, expected] of [
    [true, "/", "?newYear=eve", "eve"],
    [true, "/", "?newYear=dawn", "dawn"],
    [false, "/", "?newYear=eve", "none"],
    [true, "/members", "?newYear=dawn", "none"],
    [true, "/bulletin/sermon", "?newYear=eve", "none"],
    [true, "/", "?newYear=other", "none"],
    [true, "/", "", "none"],
  ]) {
    const dataset = enabled ? { seasonPreview: "true" } : {};
    vm.runInNewContext(seasonalBootstrapScript("off"), {
      document: { documentElement: { dataset } }, location: { pathname, search }, URLSearchParams, Intl,
      Date: class extends Date { constructor() { super("2026-12-28T20:00Z"); } },
    });
    assert.equal(dataset.newYear, expected);
    assert.equal(dataset.holidayScheme, expected === "dawn" ? "light" : expected === "eve" ? "dark" : "none");
    const preview = expected === "none" ? null : expected;
    const active = resolveSeasonalScene(new Date("2026-12-28T20:00Z"), "off", preview);
    assert.equal(dataset.newYear, active.newYear);
    assert.equal(dataset.season, active.season);
  }
});

test("Easter Sunday through Saturday uses Seattle dates, including March/April and century exceptions", () => {
  // Western Gregorian calendar. Include the 1954 and 1981 epact exceptions.
  for (const sunday of ["1954-04-18", "1981-04-19", "2026-04-05", "2027-03-28", "2028-04-16", "2038-04-25", "2100-03-28"]) {
    for (const offset of [-1, 0, 6, 7]) {
      const instant = Date.parse(sunday + "T12:00:00Z") + offset * 86400000;
      const expected = offset === 0 || offset === 6 ? "easter" : "monthly";
      for (const preference of ["auto", "on", "off"]) {
        const scene = resolveSeasonalScene(new Date(instant), preference);
        assert.equal(scene.season, preference === "off" ? "none" : expected, sunday + " " + offset);
        assert.equal(scene.newYear, "none");
        assert.equal(scene.holidayScheme, "none");
        const dataset = {};
        vm.runInNewContext(seasonalBootstrapScript(preference), {
          document: { documentElement: { dataset } }, Intl,
          Date: class extends Date { constructor() { super(instant); } },
        });
        assert.deepEqual(dataset, { ...scene });
      }
    }
  }
  for (const [instant, season] of [
    ["2027-03-28T06:59:59Z", "monthly"], ["2027-03-28T07:00:00Z", "easter"],
    ["2027-04-04T06:59:59Z", "easter"], ["2027-04-04T07:00:00Z", "monthly"],
  ]) assert.equal(resolveSeasonalScene(new Date(instant), "on").season, season);
});

test("every day of a normal and leap year has a home scene without resetting the chosen mode again", () => {
  for (let t = Date.UTC(2027, 0, 1, 12); t < Date.UTC(2029, 0, 1); t += 86400000) {
    const date = new Date(t);
    const day = date.toISOString().slice(0, 10);
    const scene = resolveSeasonalScene(date);
    assert.equal(scene.seattleDate, day);
    assert.equal(scene.holidayScheme, day === "2027-01-01" ? "light" : "none");
    const winter = [0, 11].includes(date.getUTCMonth());
    const easter = (day >= "2027-03-28" && day <= "2027-04-03") || (day >= "2028-04-16" && day <= "2028-04-22");
    assert.equal(scene.season, winter ? "christmas" : easter ? "easter" : "monthly", day);
    if (date.getUTCMonth() === 0) assert.equal(scene.newYear, "dawn", day);
    assert.equal(resolveSeasonalScene(date, "off").season, "none", day);
  }
});
