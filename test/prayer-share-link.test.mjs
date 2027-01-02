import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
const loadApp = appModuleLoader({ mocks: {
  "@/components/language-provider": { useLanguage: () => ({ t: key => key }) },
} });
const { PrayerShare, BulletinShare, PageShare } = loadApp("src/components/prayer-share.tsx");
const canonical = "https://newavely.com/prayer";

test("all share surfaces use the same named icon and mount no dialog or share payload until opened", () => {
  for (const props of [{text: "private sample"}, {buildLink: () => canonical}, PrayerShare().props, BulletinShare().props]) {
    const markup = renderToStaticMarkup(createElement(PageShare, { title: "item", ...props }));
    assert.match(markup, /page-share-trigger/);
    assert.match(markup, /aria-label="share · /);
    assert.match(markup, /aria-haspopup="dialog"/);
    assert.doesNotMatch(markup, /<dialog|private sample|https:\/\/newavely.com/);
  }
  assert.equal(renderToStaticMarkup(createElement(PageShare, {title:"item", text:"  "})), "");
});
test("bulletin sharing uses the stable public page, not an expiring image URL", () => {
  const share = readFileSync(new URL("../src/components/prayer-share.tsx", import.meta.url), "utf8");
  const bulletin = readFileSync(new URL("../src/components/bulletin-page.tsx", import.meta.url), "utf8");
  assert.equal(BulletinShare().props.buildLink("https://preview.example.org"), "https://preview.example.org/bulletin");
  assert.match(bulletin, /bulletin.published !== false.*bulletin.event_date === latestDate \? <BulletinShare text=/);
  assert.match(share, /buildLink\?\.\(window.location.origin\)/);
});

test("prayer sharing always targets the canonical latest page, even from history or preview", () => {
  const { buildLink, description } = PrayerShare().props;
  assert.equal(description, "prayerPermanentShare");
  for (const page of ["https://newavely.com", "https://newavely.com/prayer?id=older&page=2#prayer-history",
    "http://localhost:3020", "https://preview.example.org/prayer?new=1&edit=1"]) {
    assert.equal(buildLink(page), canonical);
  }
});

test("copy control handles success and denied clipboard access without changing public permissions", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const ui = read("../src/components/prayer-meeting-page.tsx");
  assert.match(ui, /meeting && !editorActive && !error/);
  assert.match(ui, /editorActive = editing \|\| creating \|\| regenerating/);
  const share = read("../src/components/prayer-share.tsx");
  assert.match(share, /await navigator.clipboard.writeText\(copyValue\)/);
  assert.match(share, /setCopyState\("failed"\)/);
  assert.match(share, /readOnly value=\{url\}/);
  assert.match(share, /aria-haspopup="dialog"/);
  assert.match(share, /showModal\(\)/);
  assert.match(share, /QRCodeSVG value=\{url\}.*marginSize=\{4\}/);
  assert.match(share, /setExpanded\(!expanded\)/);
  const page = read("../src/app/prayer/page.tsx");
  assert.match(page, /supabase.rpc\("get_latest_prayer_meeting"\)/);
  assert.match(page, /Ignore all event\/history query parameters for public viewers/);
});

test("QR pattern stays identical to the fixed prayer URL across meetings", () => {
  const render = value => renderToStaticMarkup(createElement(QRCodeSVG, { value, size: 640, marginSize: 4, level: "M" }));
  const expected = render(canonical);
  assert.match(expected, /<path/);
  for (const id of ["event-one", "event-two"]) {
    const page = canonical + "?id=" + id;
    assert.equal(render(PrayerShare().props.buildLink(page)), expected);
    assert.notEqual(render(page), expected);
  }
});

test("worship progress shares only the selected Sunday and retains the internal access notice", () => {
  const { WorshipProgressShare } = loadApp("src/app/worship/worship-progress-share.tsx");
  for (const day of ["2027-01-03", "2026-12-27"]) {
    const { props } = WorshipProgressShare({ day });
    assert.equal(props.description, "shareInternalLink");
    assert.equal(props.text, undefined);
    assert.ok(props.title.includes(day));
    assert.equal(props.buildLink("https://newavely.com/worship/preview?task=script&diagnose=1#private"),
      "https://newavely.com/worship?date=" + day);
  }
});
