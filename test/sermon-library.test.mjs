import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { translate } = appModuleLoader()("src/lib/i18n.ts");
const list = [
  { id: "one", date: "2026-12-06", state: "draft", title: "One", preacher: "Guest" },
  { id: "two", date: "2026-12-27", state: "ready", title: "새로운 삶", preacher: "김예시 목사" },
  { id: "three", date: "2026-12-13", state: "ready", title: "Three", preacher: "Guest" },
];
function library(locale) {
  const { SermonLibrary } = appModuleLoader({ mocks: {
    "./language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
  } })("src/components/sermon-library.tsx");
  return (props = {}) => load(renderToStaticMarkup(createElement(SermonLibrary, { list, query: "", ...props })));
}

test("sermon library highlights the newest service once and keeps draft and ready materials accessible", () => {
  const render = library("ko");
  const $ = render({ selectedId: "one" });
  assert.deepEqual($("button strong").toArray().map(el => $(el).text()), ["새로운 삶","Three","One"]);
  assert.equal($("li").length, 2);
  assert.match($('[aria-current="true"]').text(), /초안/);
  assert.match($("section > button").text(), /준비 완료/);
  assert.equal(render({ pending: true })("button:disabled").length, 3);
  assert.equal(render({ list: [list[0]] })("ul").length, 0);
  assert.equal(list[0].id, "one");
});

test("registered preacher lookups preserve the credit and never nest a second button or link guest credits", () => {
  const $ = library("ko")({ list: [...list, { ...list[0], id: "external", preacher: "김예시 목사 (외부 초청)" }] });
  assert.equal($("[data-profile-name]").length, 1);
  assert.equal($("button [data-profile-name]").attr("data-profile-name"), "김예시");
  assert.equal($("[data-profile-name]").text(), "김예시 목사");
  assert.equal($("button button").length, 0);
  assert.match($("li").text(), /외부 초청/);
});

test("search includes the lead sermon, formatted dates, names and titles in both languages", () => {
  for (const locale of ["ko","en"]) {
    const render = library(locale);
    for (const query of ["2026-12-27", "12.27", "12/27", " 김예시 ", "새로운 삶", locale === "ko" ? "12월 27일" : "December 27"]) {
      const $ = render({ query });
      assert.equal($("li strong").text(), "새로운 삶");
      assert.equal($("section > button").length, 0);
    }
    assert.equal(render({ query: "guest" })("li").length, 2);
    assert.equal(render({ query: "zzz" })('[role="status"]').text(), translate(locale, "sermonNoMatches"));
    assert.equal(render({ list: [] })('[role="status"]').text(), translate(locale, "sermonEmpty"));
    assert.equal(render({ list: [], loadError: true })('[role="status"]').length, 0);
  }
});

test("sermon dividers sit between naturally sized rows with room above and below the text", () => {
  const css = readFileSync("src/components/sermon-workflow.module.css", "utf8");
  assert.match(css, /\.libraryList li \+ li\s*\{[^}]*border-block-start:/);
  assert.match(css, /\.library \.entry\s*\{[^}]*padding: 16px 8px/);
  assert.doesNotMatch(css, /\.(?:libraryList|entry)\s*\{[^}]*(?:max-height:|(?:\s|;)height:|overflow-y:)/);
});
