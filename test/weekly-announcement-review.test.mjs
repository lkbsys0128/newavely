import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as parse } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day="2026-12-27";
const row={title:"안내",body:"공지 사항",url:"",phase:"start",category:""};
const week={day,revision:2,source:"app",approved:false,approvedAt:null,rows:[row],editor:true,approver:false};
const load=appModuleLoader({mocks:{
  "next/link":({href,children})=>createElement("a",{href},children),
  "@/components/language-provider":{useLanguage:()=>({locale:"ko",t:key=>key})},
  "./actions":{},
}});
const {WeeklyAnnouncementsEditor}=load("src/app/worship/announcements/weekly-announcements-editor.tsx");
const {announcementPositions,placeAnnouncement}=load("src/lib/announcements.ts");
const render=(changes={})=>parse(renderToStaticMarkup(createElement(WeeklyAnnouncementsEditor,{
  currentDay:day,maxDay:"2027-01-03",initial:{...week,...changes},
})));

test("first Sunday guidance remains visible to editors all month and outside the announcement copy",()=>{
  for (const changes of [{}, {day:"2027-01-03",rows:[],revision:0}]) {
    const page=render(changes);
    assert.equal(page('section[aria-labelledby="ads-list-title"] > p:contains("adsFirstSundayHint")').length,1);
    assert.doesNotMatch(page("ol").text(),/adsFirstSundayHint/);
  }
  assert.doesNotMatch(render({editor:false})("body").text(),/adsFirstSundayHint/);
});

test("the editor can hand off a saved draft, and an owner or pastoral approver can approve the current week",()=>{
  const editor=render();
  assert.match(editor("section").text(),/adsAwait.*adsPass/);
  assert.equal(editor('button[aria-label^="adsShare ·"]').length, 1);
  assert.doesNotMatch(editor("section").text(),/adsConfirm/);
  assert.equal(editor("textarea").length,0);
  assert.equal(editor("button").filter((_,button)=>editor(button).text()==="adsImportGraduates").length,1);
  assert.equal(editor("ol li summary strong").text(), "안내");
  assert.equal(editor("ol li details p").text(), "공지 사항");
  assert.equal(editor("ol li details[open]").length, 0);
  const approver=render({approver:true});
  assert.match(approver("section").text(),/adsReview.*adsConfirm/);
  assert.equal(approver('button[aria-label^="adsShare ·"]').length, 0);
  const reader=render({editor:false});
  assert.match(reader("section").text(),/adsApprovalAccess/);
  assert.equal(reader('button[aria-label^="adsShare ·"]').length, 0);
  assert.doesNotMatch(reader("body").text(),/adsShare|adsConfirm|adsAdd|adsImport|adsEdit/);
});

test("approval is unavailable outside the current service, for empty or incomplete rows and after approval",()=>{
  for (const [overrides,reason] of [
    [{day:"2026-12-20",editor:false},"adsArchive"],[{day:"2027-01-03"},"adsDraftOnly"],
    [{revision:0,source:null,rows:[]},"adsBegin"],[{rows:[{...row,phase:"end"}]},"adsNeedStart"],
    [{approved:true,approvedAt:"2026-12-26T19:00:00Z"},"adsDone"],
  ]) {
    const page=render({...overrides,approver:true});
    assert.ok(page("section").text().includes(reason),reason);
    assert.equal(page('button[aria-label^="adsShare ·"]').length, 0);
    assert.doesNotMatch(page("body").text(),/adsConfirm|adsShare/);
  }
  const recheck=render({approvedAt:"2026-12-26T19:00:00Z",approver:true});
  assert.match(recheck("section").text(),/adsEditAgain.*adsConfirm/);
  assert.equal(recheck('button[aria-label^="adsShare ·"]').length, 0);
});

test("weekly announcements group mixed rows by phase, retain category and restart numbering", () => {
  const rows = ["end","start","other","start","end"].map((phase, i) => ({
    ...row, phase, title: String(i), category: i === 3 ? "모임" : "",
  }));
  const page = render({ rows });
  const sections = page('section[aria-labelledby^="ads-phase-"]');
  assert.deepEqual(sections.find("h3").map((_, h) => page(h).text()).get(),
    ["adsPhaseStart adsCount", "adsPhaseEnd adsCount", "adsPhaseOther adsOne"]);
  assert.deepEqual(sections.find("summary strong").map((_, el) => page(el).text()).get(), ["1","3","0","4","2"]);
  assert.deepEqual(sections.find("summary > span[aria-hidden]").map((_, el) => page(el).text()).get(),
    ["01","02","01","02","01"]);
  assert.equal(sections.find("summary small").text(), "모임");
  assert.deepEqual(sections.find('button[aria-haspopup="dialog"]').map((_, el) => page(el).attr("aria-label")).get(),
    ["adsReorder · adsPhaseStart", "adsReorder · adsPhaseEnd"]);
  assert.equal(render({ rows, editor: false })('section[aria-labelledby^="ads-phase-"] button').length, 0);
  assert.equal(sections.eq(1).find("li button").first().attr("aria-label"), "adsEdit · adsPhaseEnd 1 · 0");
  assert.equal(render({ rows: [] })("h3").length, 0);
  assert.equal(render({ rows: [rows[0]], editor: false })("h3").text(), "adsPhaseEnd adsOne");
});

test("phase positions target the right slots for edits, inserts and moves between sections", () => {
  const rows = ["start","end","start","end"].map((phase, i) => ({ ...row, phase, title: String(i) }));
  const reorder = (index, phase, position) => {
    const slots = announcementPositions(rows, index, phase);
    assert.ok(position < slots.length);
    const next = placeAnnouncement(rows, index, { ...row, phase, title: "edited" }, slots[position]);
    return Array.from(next, item => item.title);
  };
  assert.deepEqual(reorder(3, "end", 0), ["0", "edited", "2", "1"]);
  assert.deepEqual(reorder(0, "start", 1), ["2", "1", "edited", "3"]);
  assert.deepEqual(reorder(1, "end", 0), ["0", "edited", "2", "3"]);
  assert.deepEqual(reorder(1, "start", 1), ["0", "edited", "2", "3"]);
  assert.deepEqual(reorder(4, "start", 2), ["0", "1", "2", "edited", "3"]);
  assert.deepEqual(reorder(0, "other", 0), ["1", "2", "3", "edited"]);
  assert.equal(announcementPositions([rows[1]], 1, "start")[0], 0);
});

test("church events open separately from the weekly announcements and stay out of the list", () => {
  for (const changes of [{}, { rows: [], revision: 0 }, { editor: false, approved: true }]) {
    const page = render(changes);
    const link = page('a[href="https://hyungjae.org/event/"]');
    assert.equal(link.length, 1);
    assert.equal(link.text(), "adsChurchEvents");
    assert.equal(link.attr("target"), "_blank");
    assert.equal(link.attr("rel"), "noopener noreferrer");
    assert.equal(link.closest("ol, dialog, details").length, 0);
  }
});

test("the weekly list links to templates with the selected Sunday", () => {
  const page = render({ day: "2026-12-20", editor: false });
  assert.equal(page('header a[href="/worship/announcements/templates?date=2026-12-20"]').text(), "adsTemplates");
  assert.equal(page("ol li button").length, 0);
});

test("template readers can expand saved text and return to the same week without editing controls", async () => {
  const loadPage = appModuleLoader({ mocks: {
    "next/link": ({ href, children }) => createElement("a", { href }, children),
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "@/lib/supabase/render-navigation": { getRenderNavigation: async () => ({ role: "member" }) },
    "../actions": { searchAnnouncementTemplates: async () => ({
      data: { editor: false, templates: [{ id: "example", revision: 1, row_data: row }] },
    }) },
  } });
  const { default: page } = loadPage("src/app/worship/announcements/templates/page.tsx");
  const html = parse(renderToStaticMarkup(await page({ searchParams: Promise.resolve({ date: "2026-12-20" }) })));
  assert.equal(html('a[href="/worship/announcements?date=2026-12-20"]').text(), "adsWorkspace");
  assert.equal(html("ul details summary strong").text(), row.title);
  assert.equal(html("ul details p").text(), row.body);
  assert.doesNotMatch(html("body").text(), /adsNewTemplate|adsArchiveRead/);
});

test("after approval a bulletin sync failure does not report a failed approval or trigger a second write",async()=>{
  const calls=[];
  const rpc=async(name,args)=>{
    calls.push([name,args.p_expected,args.p_operation]);
    return {data:{...week,approved:true,revision:3}};
  };
  const server=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"example"},supabase:{rpc}})},
    "@/lib/bulletin-worship-sync-server":{syncBulletinWorshipDraft:async()=>{throw new Error("unavailable");}},
    "@/lib/worship-sources":{},"@/lib/google-sheets":{},"@/lib/prayer-meetings":{},"@/lib/sermons":{},
  }});
  const result=await server("src/app/worship/announcements/actions.ts").editWeeklyAnnouncements({action:"approve",day,revision:2});
  assert.deepEqual(calls,[["manage_weekly_announcements",2,"approve"]]);
  assert.equal(result.data.approved,true);
  assert.equal(result.message,"adsApprovalDeferred");
});

test("authorized studio opens for a saved draft but stays off the public demo and unauthorized views",()=>{
  for(const [slides,preview,visible] of [[true,false,true],[false,false,false],[true,true,false]]){
    const $=parse(renderToStaticMarkup(createElement(WeeklyAnnouncementsEditor,{
      initial:week,currentDay:day,maxDay:day,slides,preview,
    })));
    assert.equal($("#approved-slides").length,Number(visible));
    if(visible) assert.match($("#approved-slides").text(),/광고 초안.*v2/);
  }
});

test("only editors can import birthdays and a full week can refresh an existing list",()=>{
  assert.doesNotMatch(render({editor:false})("body").text(),/adsAddBirthdays|adsRefreshBirthdays/);
  const rows=Array(50).fill(row);
  const add=render({rows});
  assert.ok(add('button:contains("adsAddBirthdays")').is(":disabled"));
  const edit=render({rows:[{...row,title:"12월 생일 축하"},...rows.slice(1)]});
  assert.ok(edit('button:contains("adsRefreshBirthdays")').is(":enabled"));
});
