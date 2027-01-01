import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { publicPageFixture, publishedBulletin, draftBulletin } from "./helpers/public-page-fixture.mjs";

test("publisher shortcuts keep the public edition and only the dated review opens the same-day draft", async () => {
  // The server receives the same undated request for /bulletin#apply and /bulletin#songs.
  const fixture = publicPageFixture({ access: ["publish"] });
  const reader = await fixture.render("bulletin");
  assert.equal(reader.bulletin, publishedBulletin);
  assert.equal(reader.reviewDate, publishedBulletin.event_date);
  assert.doesNotMatch(JSON.stringify(reader), /Private draft/);
  assert.equal(fixture.calls.filter(call => call.name === "get_bulletin_history").length, 1);
  const review = await fixture.render("bulletin", { date: reader.reviewDate });
  assert.equal(review.bulletin, draftBulletin);
  assert.equal(review.canEdit, false);
  const member = await publicPageFixture().render("bulletin", { date: reader.reviewDate });
  assert.equal(member.bulletin, publishedBulletin);
  assert.equal(member.reviewDate, undefined);
  const editor = await publicPageFixture({ access: ["publish", "bulletin"] }).render("bulletin");
  assert.equal(editor.bulletin, draftBulletin);
  assert.equal(editor.reviewDate, undefined);
});

const row = { id: "songs", person: "", image: "", standing: false, title: "경배와 찬양", body: "첫 곡\r\n두 번째", url: "" };
const { bulletinSongs } = appModuleLoader()("src/lib/bulletin-week.ts");

test("only aligned, current manual translations label songs, with the original search targets", () => {
  const bilingual = { ...row, en: { body: { source: row.body, value: "First\nSecond" } } };
  for (const locale of ["ko", "en"]) {
    const { BulletinSongList } = appModuleLoader({ mocks: {
      "./language-provider": { useLanguage: () => ({ locale, t: key => key }) },
    } })("src/components/bulletin-song-list.tsx");
    const $ = load(renderToStaticMarkup(createElement(BulletinSongList, { row: bilingual })));
    assert.deepEqual($("a span[dir]").map((_, el) => $(el).text()).get(),
      locale === "en" ? ["First", "Second"] : ["첫 곡", "두 번째"]);
    assert.deepEqual($("a").map((_, el) => new URL($(el).attr("href")).searchParams.get("search_query")).get(),
      ["첫 곡 찬양", "두 번째 찬양"]);
  }
  for (const body of [{ source: "older", value: "First\nSecond" }, { source: row.body, value: "One" }]) {
    assert.ok(bulletinSongs({ ...row, en: { body } }).every(song => !song.en));
  }
});

test("single-song bulletin links retain validated HTTPS ports and reject unsafe alternatives", () => {
  const single = url => bulletinSongs({ ...row, body: "한 곡", url })[0];
  for (const url of ["https://example.org:8443/song", "https://example.org:443?q=1"]) {
    assert.equal(single(url).href, url);
    assert.equal(single(url).search, false);
    assert.ok(bulletinSongs({ ...row, url }).every(song => song.search));
  }
  for (const url of ["https://example.org:99999/song", "https://login@example.org:443", "https://example.org:80@other.org",
    "https://example.org:443\\path", "https://example.org:443/with spaces", "http://example.org:8443", "javascript:alert(1)"]) {
    assert.ok(single(url).search);
  }
});
