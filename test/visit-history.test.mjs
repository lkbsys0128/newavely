import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { visitHistoryPage } = appModuleLoader()("src/lib/visit-history.ts");
const visit = (date, title, status = "present") => ({ date, title, status });

test("attendance pages keep a partial last day together without skipping or duplicating records", () => {
  const records = Array.from({ length: 26 }, (_, i) => visit("2026-12-" + String(31 - i).padStart(2, "0"), null));
  records[23].date = records[22].date;
  const first = visitHistoryPage(records.slice(0, 24));
  assert.equal(first.size, 22);
  assert.equal(first.more, true);
  const next = visitHistoryPage(records.slice(first.size));
  assert.equal(next.more, false);
  assert.equal(next.months.get("2026-12")[0].cells[2].length, 2);
  assert.equal(first.size + next.size, records.length);
  assert.equal(visitHistoryPage(records.slice(0, 23)).more, false);
});

for (const locale of ["ko", "en"]) {
  test(`personal history groups by calendar date and separates absence from missing records in ${locale}`, () => {
    const { translate } = appModuleLoader()("src/lib/i18n.ts");
    const messages = appModuleLoader()("src/lib/space-messages.ts");
    const words = locale === "ko" ? messages.spaceKo : messages.spaceEn;
    const { VisitHistory } = appModuleLoader({ mocks: {
      "../language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
      "./common": {},
      "next/link": "a",
    } })("src/components/member-space/visits.tsx");
    const render = records => load(renderToStaticMarkup(createElement(VisitHistory, { records })));
    const $ = render([visit("2027-01-03", "순모임", "absent"), visit("2027-01-03", "주일 예배"),
      visit("2027-01-03", "특별 모임", "excused"), visit("2026-12-30", null)]);
    assert.equal($("table").length, 2);
    $("table").each((index, element) => {
      const table = $(element);
      const month = (locale === "ko" ? ["2027년 1월", "2026년 12월"] : ["Jan 2027", "Dec 2026"])[index];
      assert.equal(table.attr("aria-label"), month);
      assert.equal(table.parent().attr("tabindex"), "0");
      assert.equal(table.parent().attr("aria-label"), words.mxVisits);
      const first = table.find("thead th[scope=col]").first();
      assert.equal(first.find('[aria-hidden="true"]').text(), month);
      assert.equal(first.find(".visually-hidden").text(), locale === "ko" ? "날짜" : "Date");
    });
    assert.equal($("time").length, 2);
    assert.equal($("time").first().attr("datetime"), "2027-01-03");
    assert.match($("time").first().text(), /일|Sun/);
    assert.deepEqual($("tbody tr").first().find("td").toArray().map(td => $(td).text()),
      [words.mxPresent, words.mxAbsent, words.mxNoVisit]);
    assert.equal($("tbody tr").last().children().last().text(), words.mxPresent);
    assert.ok($("tbody").first().text().includes("특별 모임" + words.mxExcused));
    assert.equal($("a[href='/profile']").length, 0);
    const special = render([visit("2026-12-25", "성탄 예배")]);
    assert.equal(special("tbody tr").length, 1);
    assert.equal(special("td[colspan='3']").text(), "성탄 예배" + words.mxPresent);
    assert.equal(render([])("p").text(), words.mxEmptyVisits);
  });
}
