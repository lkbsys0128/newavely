import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader({mocks:{
  "@/components/language-provider": {
    useLanguage: () => ({locale:"ko",t:key=>key}),
    LocalizedText: ({id})=>createElement("span",null,id),
  },
  "next/link": ({children,href,className}) => createElement("a",{href,className},children),
}});
const { WorshipOverview } = load("src/app/worship/worship-overview.tsx");
const { SharedWorshipDashboard } = load("src/app/worship/shared-worship-dashboard.tsx");
const { worshipHref, worshipTaskView } = load("src/lib/worship-workspaces.ts");
const { steps } = load("src/lib/weekly-worship.ts");
const day = "2027-01-03";
const render = (component,props) => html(renderToStaticMarkup(createElement(component,props)));
const overview = (week={})=>render(WorshipOverview,{
  week:{day,editor:true,tasks:{},advertisementsConfirmed:false,...week},current:day,
  hrefFor:view=>worshipHref(view,day),taskHrefFor:key=>worshipHref(worshipTaskView(key),day),
});

test("all seven tasks appear once under their owners, including the next action",()=>{
  const $=overview({tasks:{music:{state:"done",basis:"native-music:1",assignee:"예시"}}});
  const owners=$("[data-owner]");
  assert.deepEqual(owners.toArray().map(el=>$(el).attr("data-owner")),["sermon","music","service","script"]);
  assert.equal(owners.children("a").length,steps.length);
  for(const key of steps) {
    const group=worshipTaskView(key).team ?? key;
    assert.equal($('[data-owner='+group+'] > a[href$="task='+key+'"]').length,1);
  }
  assert.match($("[data-owner=music] h3").text(),/wwBand.*wwDone.*1 \/ 1/);
  assert.match($("[data-owner=music] > a").text(),/예시/);
  assert.equal($("h2 + a").attr("href"),$('[data-owner=service] > a').first().attr("href"));
  assert.equal($('h3 a[href="/worship/teams/service?date='+day+'"]').length,1);
  assert.equal($("#worship-teams, [href=\"#worship-teams\"]").length,0);
});

test("individual duties allow task links without granting access to the whole team",()=>{
  const $=overview({editor:false,overviewTeams:["music"],dutySteps:["adSlides"],editableSteps:["adSlides"],
    sermonInfo:{title:"비공개 제목",passage:"비공개 본문"}});
  assert.equal($("[data-owner=service] h3 a, h2 + a").length,0);
  assert.equal($("[data-owner=music] h3 a").length,1);
  assert.equal($("[data-owner=service] > a").length,1);
  assert.match($("[data-owner=service] > a").text(),/wwMine/);
  assert.doesNotMatch($("body").text(),/비공개/);
});

test("shared progress keeps static tasks and only links assigned workspaces",()=>{
  const progress=Object.fromEntries(steps.map(key=>[key,key==="ads"?"done":"todo"]));
  const $=render(SharedWorshipDashboard,{data:{day,progress},teams:["service","welcome"]});
  assert.equal($("[data-owner] > div").length,steps.length);
  assert.equal($("[data-owner] a").length,1);
  assert.equal($("[data-owner=service] h3 a").attr("href"),"/worship/teams/service?date="+day);
  assert.match($("[data-owner=service] h3").text(),/1 \/ 4/);
  assert.equal($('a[href="/ministry/welcome?date='+day+'"]').length,1);
  assert.equal($("progress").attr("value"),"1");
});
