import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = appModuleLoader();
const { bulletinTabFromHash, bulletinTabHash } = read("src/lib/bulletin-tabs.ts");
const { bulletinApplications, bulletinSongs, hasBulletinSongs } = read("src/lib/bulletin-week.ts");
const praise = { title: "경배와 찬양", body: " First & #1 \r\n\n 두 번째 ", url: "https://example.org/list" };

test("weekly entry links target existing sections without replacing their canonical URLs", () => {
  for (const [hash, section, canonical] of [
    ["#songs", "예배 순서", "#worship"],
    ["#apply", "말씀노트", "#sharing"],
  ]) {
    assert.equal(bulletinTabFromHash(hash), section);
    assert.equal(bulletinTabHash(section, hash), canonical);
    assert.equal(bulletinTabHash("광고", hash), "#news");
    assert.equal(bulletinTabFromHash(hash + "?id=test"), "");
  }
  assert.equal(bulletinTabFromHash("#notes"), "말씀노트");
  assert.equal(bulletinTabHash("예배 순서", "#notes"), undefined);
});

test("song searches are explicit, encoded and ordered, never guessing which song a row link matches", () => {
  const songs = bulletinSongs(praise);
  assert.deepEqual(Array.from(songs, song => song.title), ["First & #1", "두 번째"]);
  for (const { title, search, href } of songs) {
    const url = new URL(href);
    assert.ok(search);
    assert.equal(url.origin + url.pathname, "https://www.youtube.com/results");
    assert.deepEqual([...url.searchParams], [["search_query", title + " 찬양"]]);
  }
  const single = { ...praise, title: "결단 찬양", body: "한 곡" };
  assert.equal(bulletinSongs(single)[0].href, single.url);
  assert.equal(bulletinSongs(single)[0].search, false);
  for (const url of ["", "http://example.org", "//example.org", "javascript:alert(1)", "https://user@host.test"]) {
    assert.equal(bulletinSongs({ ...single, url })[0].search, true);
  }
  assert.equal(hasBulletinSongs({ ...single, body: "  " }), false);
  assert.equal(bulletinSongs({ ...praise, title: "기도" }).length, 0);
  assert.doesNotThrow(() => bulletinSongs({ ...praise, url: "", body: "\ud800" }));
});

test("a sending song works on its own and an empty or unrelated row stays silent", () => {
  for (const title of ["파송 찬양", "파송찬양", " 파송  찬양 "]) {
    const row = { ...praise, title, body: "한 곡" };
    assert.equal(hasBulletinSongs(row), true);
    assert.equal(bulletinSongs(row)[0].href, row.url);
    assert.equal(bulletinSongs({ ...row, body: "   " }).length, 0);
  }
  assert.equal(hasBulletinSongs({ ...praise, title: "파송 찬양 후 광고" }), false);
});

test("only application prompts from the current bilingual row enter the notes editor", () => {
  const row = { title: "적용하기", person: "", body: "Q1. 오늘은?", en: { body: { source: "Q1. 오늘은?", value: "Q1. Today?" } } };
  assert.deepEqual({ ...bulletinApplications(row)[0] }, { question: "오늘은?", en: "Today?", answer: "" });
  assert.equal(bulletinApplications({ ...row, body: "새 질문" })[0].en, undefined);
  assert.equal(bulletinApplications({ ...row, body: " " }).length, 0);
  assert.equal(bulletinApplications({ ...row, title: "묵상하기" }).length, 0);
});

test("each song has one clearly labelled action in both languages", () => {
  for (const locale of ["ko", "en"]) {
    const { translate } = read("src/lib/i18n.ts");
    const { BulletinSongList } = appModuleLoader({ mocks: {
      "./language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
    } })("src/components/bulletin-song-list.tsx");
    const render = row => load(renderToStaticMarkup(createElement(BulletinSongList, { row })));
    const $ = render(praise);
    assert.equal($("li a").length, 2);
    assert.ok($("a").first().text().includes(locale === "ko" ? "YouTube 검색" : "Search YouTube"));
    assert.equal($("a").first().attr("rel"), "noopener noreferrer");
    const linked = render({ ...praise, body: "One" });
    assert.equal(linked("a").attr("href"), praise.url);
    assert.ok(linked("a").text().includes(translate(locale, "bulletinSongOpen")));
  }
});
