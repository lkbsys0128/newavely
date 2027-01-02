import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day = "2027-01-03";
const load = appModuleLoader({ mocks: {
  "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
  "./actions": {},
  "next/navigation": { useRouter: () => ({}) },
  "next/link": ({children, href}) => createElement("a", {href}, children),
  "./worship-overview": { WorshipTeamShortcuts: () => null },
  "./worship-music-editor": {}, "./worship-song-downloads": {},
} });
const { WorshipBoard } = load("src/app/worship/worship-board.tsx");
const pending = { managedAds: true, sheetError: true };
function render(week = {}, props = {}) {
  return html(renderToStaticMarkup(createElement(WorshipBoard, {
    initial: { day, editor: true, materials: pending, tasks: {}, ...week },
    team: "service", current: day, task: "ads", canOpenAds: true, ...props,
  })));
}

test("service editors only edit slides, individual slide duties cannot open neighboring tasks", () => {
  const limited = {editor:false,overviewTeams:[],dutySteps:["sermonSlides"],editableSteps:["sermonSlides"]};
  const one = render({...limited, materials: {sermonZip:"file"}}, {task:"sermonSlides",canOpenAds:false});
  assert.equal(one("#prep-sermonSlides button[data-complete=false]").length,1);
  assert.equal(one("#worship-material-files").length,0);
  assert.equal(one("#prep-adSlides, #prep-ads, #prep-bulletin, a[href^='/worship/cue']").length,0);
  const team = {...limited,overviewTeams:["service"],editableSteps:["sermonSlides","adSlides"]};
  const teamBoard = render({...team, advertisementsConfirmed:true, materials:{adsZip:"file"}},{task:"adSlides"});
  assert.equal(teamBoard("#prep-adSlides button[data-complete=false]").length,1);
  assert.equal(teamBoard("#worship-material-files").length,1);
  assert.equal(render(team,{task:"bulletin"})("form").length,0);
  assert.equal(render(team,{task:"ads"})("form").length,0);
});

test("a managed draft opens weekly announcements directly without a false source warning", () => {
  const $ = render();
  assert.equal($("a[href='/worship/announcements?date=2027-01-03']").length, 1);
  assert.equal($("#worship-material-files a[href='#prep-ads']").length, 1);
  assert.match($("#prep-ads a").text(), /adsWorkspaceadsPending/);
  assert.match($("#prep-ads").text(), /wwServiceAdsHint/);
  assert.doesNotMatch($("body").text(), /wwPartial|wwAdsSheetUnavailable|wwNoNote/);
  assert.equal($("button[aria-controls=prep-ads],form").length, 0);
  assert.equal($("button[aria-controls^=prep-]").length, 2);
});
test("real source failures stay visible and spreadsheet weeks retain the manual workflow", () => {
  const $ = render({ materials: { ...pending, driveError: true, docsError: true } });
  assert.match($("header").text(), /wwSlidesUnavailable/);
  assert.match($("details").text(), /wwMusicSourceUnavailable/);
  const sheet = render({ materials: { sheetError: true } });
  assert.match(sheet("header").text(), /wwAdsSheetUnavailable/);
  assert.equal(sheet("#prep-ads form").length, 0);
  const ready = render({ materials: { digest: "sheet" }, links: { ads: "/sheet" } });
  assert.equal(ready("#prep-ads a[href='/sheet']").length, 1);
  assert.equal(ready("#prep-ads input[value=done]:enabled").length, 1);
});
test("slide completion waits for an upload and ad approval while bulletin status is read-only", () => {
  const missing = render({advertisementsConfirmed:true}, { task: "adSlides" });
  assert.equal(missing("#prep-adSlides [data-complete]").length, 0);
  assert.match(missing("#prep-adSlides").text(), /wwSlideFileRequired.*wwSlideRecheck/);
  const uploaded = render({ materials: { ...pending, adsZip: "file" } }, { task: "adSlides" });
  assert.match(uploaded("body").text(), /wwSlideFileUploaded.*wwAfterApproval/);
  assert.equal(uploaded("#prep-adSlides [data-complete]").length, 0);
  assert.equal(uploaded("#prep-adSlides a").attr("href"), "/worship/announcements?date=" + day);

  const bulletin = render({ bulletin: "draft" }, { task: "bulletin" });
  assert.equal(bulletin("#prep-bulletin form, #prep-bulletin a, button[aria-controls='prep-bulletin']").length, 0);
  assert.match(bulletin("#prep-bulletin").text(), /wwAdsWaiting.*bulletinDraft/);
  const ads = { state: "done", note: "메모 예시", assignee: "예시", at: day };
  const $ = render({ editor: false, advertisementsConfirmed: true, tasks: { ads }, materials: {} },
    { permittedTeams: ["service"], task: "sermonSlides" });
  assert.match($("#prep-ads").text(), /wwApproved.*메모 예시/);
  assert.equal($("form, select").length, 0);
  assert.doesNotMatch($("body").text(), /wwServiceAdsHint|wwNoNote/);
});

test("both slide panels offer a single review action and preserve existing handoff information", () => {
  for (const task of ["sermonSlides", "adSlides"]) {
    const row = "#prep-" + task;
    const record = { state: "done", basis: "one", assignee: "담당자", note: "확인할 부분", revision: 4, at: day };
    const ready = { advertisementsConfirmed: true, materials: { adsZip: "file", sermonZip: "file" },
      links: { [task]: "/folder" }, tasks: { [task]: record }, basis: { [task]: "one" } };
    const done = render(ready, {task});
    assert.equal(done(row + " button").text(), "wwSlideUndo");
    assert.equal(done(row + " a").attr("href"), "/folder");
    assert.equal(done(row + " form," + row + " time").length, 0);
    assert.match(done(row).text(), /확인할 부분/);
    assert.match(done("button[aria-controls=prep-" + task + "]").text(), /담당자/);
    const changed = render({ ...ready, basis: { [task]: "two" } }, {task});
    assert.match(changed(row).text(), /wwSlideChanged/);
    assert.equal(changed(row + " button").text(), "wwSlideReviewed");
    const read = render({ ...ready, editor: false }, {task});
    assert.equal(read(row + " button").length, 0);
    assert.equal(read(row + " a").length, 1);
    const failed = render({ ...ready, materials: { ...ready.materials, driveError: true } }, {task});
    assert.equal(failed(row + " [data-complete]").length, 0);
  }
});

test("service progress counts only reviewed uploads and actual confirmations and publications", () => {
  const tasks = { sermonSlides: { state: "done", basis: "slides" }, bulletin: { state: "working" } };
  const basis = { sermonSlides: "slides" };
  const $ = render({ tasks, basis });
  const bar = $('[role="progressbar"]');
  assert.equal(bar.attr("aria-valuemax"), "4");
  assert.equal(bar.attr("aria-valuenow"), "0");
  const uploaded = render({ tasks, basis, materials: { ...pending, sermonZip: "file" } });
  assert.equal(uploaded('[role="progressbar"]').attr("aria-valuenow"), "1");
  assert.equal(uploaded('[data-complete="true"]').length, 1);
  assert.deepEqual(uploaded('[role="progressbar"] [data-state]').map((_, el) => uploaded(el).attr("data-state")).get(),
    ["review", "done", "todo", "todo"]);
  const approved = render({ tasks, basis, bulletin: "published", advertisementsConfirmed: true,
    materials: { managedAds: true, sermonZip: "file" } });
  assert.equal(approved('[role="progressbar"]').attr("aria-valuenow"), "3");
  assert.match(approved("#prep-bulletin").text(), /wwPublished/);
});

test("the bulletin row opens the dated issue once and keeps missing issues out of the latest reader", () => {
  const props = { task: "bulletin", canSyncBulletin: true };
  const links = { bulletin: "/bulletin?date=" + day };
  const week = { links, advertisementsConfirmed: true, checked: day };
  for (const bulletin of ["draft", "published"]) {
    const $ = render({ ...week, bulletin }, props);
    assert.equal($("#prep-bulletin a").length, 1);
    assert.equal($("#prep-bulletin a").attr("href"), links.bulletin);
    assert.equal($("#prep-bulletin").text(), "wwBulletin" + (bulletin === "draft" ? "bulletinDraft" : "wwPublished"));
    assert.equal($("#prep-bulletin time, #prep-bulletin button, #prep-bulletin [target]").length, 0);
  }
  const missing = render(week, props);
  assert.equal(missing("#prep-bulletin a").attr("href"), links.bulletin + "&worshipSync=1#worship-bulletin-sync");
  assert.equal(render(week, { task: "bulletin" })("#prep-bulletin a").length, 0);
  const preview = render({ ...week, bulletin: "draft" }, { ...props, preview: [] });
  assert.equal(preview("#prep-bulletin a").attr("href"), "/worship/preview/bulletin-sync");
});

test("announcement navigation respects the workspace permission and preview scope", () => {
  const denied = render({ editor: false }, { canOpenAds: false });
  assert.equal(denied('a[href*="/announcements"],form').length, 0);
  assert.equal(denied('button[aria-controls="prep-ads"]').length, 1);
  const scoped = render({ editor: false }, {
    preview: [], previewParams: { first: "1" }, permittedTeams: ["service"], canOpenAds: false,
  });
  assert.equal(scoped("#prep-ads a").attr("href"),
    "/worship/preview/announcements?date=2027-01-03&role=reader&first=1&teamOnly=1");
});

test("the prayer field is limited to open bulletin workspaces and reflects delegated editing", () => {
  const week = { editor: false, canBulletin: true, basis: { bulletin: "a".repeat(32) } };
  const props = { prayer: { initial: { name: "Example", rotation: "Other" }, canPublish: false } };
  const $ = render(week, props);
  assert.match($("header").text(), /prepPrayerAccess/);
  assert.doesNotMatch($("header").text(), /wwReadOnly/);
  assert.equal($('[aria-label="cuePrayer"]').length, 0);
  assert.equal($('a[href="/worship?date=2027-01-03&prayer=1#prayer-leader"]').length, 1);
  for (const denied of [render(week), render({ ...week, canBulletin: false }, props),
    render({ ...week, day: "2026-12-27" }, props)]) {
    assert.equal(denied('[aria-label="cuePrayer"], a[href*="#prayer-leader"]').length, 0);
  }
});
