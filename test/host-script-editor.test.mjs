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
  "next/navigation": {useRouter: () => ({})},
  "next/link": ({children}) => createElement("a", null, children),
  "./worship-overview": {}, "./worship-music-editor": {}, "./worship-song-downloads": {},
} });
const { ScriptEditor } = load("src/app/worship/script-editor.tsx");
const { WorshipBoard } = load("src/app/worship/worship-board.tsx");
const { hostFields, createScript } = load("src/lib/worship-mc.ts");
const sermonInfo = {title:"감사",passage:"시 100편"};
const week = {day, sermonInfo, editor:true, canImport:true, advertisementsConfirmed:true,
  materials:{digest:"sample"}, basis:{script:"v1"}, tasks:{}};
const host = {...hostFields(day,sermonInfo),source:"v1"};
const draft = {state:"review",host,script:createScript([{phase:"start",title:"모임",body:"수요일 오후 3시"}],host)};
const render = (component,props) => html(renderToStaticMarkup(createElement(component,props)));
const editor = (props={}) => render(ScriptEditor,{week,draft,current:true,saved:true,clean:true,...props});

test("first-time hosts see a single setup screen and can draft without opening AI or roster tools",()=>{
  const $ = render(WorshipBoard,{initial:week,current:day,task:"script"});
  assert.equal($("h1").text(),"wwScriptText");
  assert.equal($("ol li").length,3);
  assert.equal($("button[aria-controls=prep-script]").length,0);
  assert.equal($("button:contains('mcMake')").length,1);
  assert.match($("form").text(),/mcRosterSheet/);
  assert.doesNotMatch($("form").text(),/mcBirth|mcGuests|mcGraduates|mcReaders|mcFindNames/);
  assert.ok($("[data-ai-skill=host]").parents("details:not([open])").length);
  assert.doesNotMatch($("form").text(),/mcPublish|mcRehearse|mcNoScript/);
  assert.equal($("form button[type=submit]").length,0);
});

test("unconfirmed, stale, invalid and unsaved drafts never offer publication",()=>{
  const reviewed = editor();
  assert.equal(reviewed("button:contains('mcPublish')[disabled]").length,1);
  assert.equal(reviewed("input[type=checkbox]:not(:checked)").length,1);
  for (const props of [{week:{...week,advertisementsConfirmed:false}}, {clean:false}, {current:false},
    {week:{...week,canImport:false}}, {week:{...week,basis:{script:"v2"}}}, {draft:{...draft,script:"미정"}}]) {
    assert.equal(editor(props)("button:contains('mcPublish')").length,0);
  }
  assert.equal(editor({clean:false})("button:contains('mcSave')").length,1);
  assert.equal(editor({saved:false})("button:contains('mcRehearse')").length,1);
});

test("the read-only host page omits the draft and only opens a current confirmed final",()=>{
  const initial = {...week,editor:false,tasks:{script:{...draft,script:"PRIVATE",state:"done",basis:"v1",
    published:"FINAL",at:"2027-01-03T03:00:00Z",revision:2}}};
  for (const approved of [true,false]) {
    const $=render(WorshipBoard,{initial:{...initial,advertisementsConfirmed:approved},current:day,task:"script"});
    assert.equal($("form").length,0);
    assert.equal($("button:contains('mcRead')").length,Number(approved));
    assert.doesNotMatch($.html(),/PRIVATE|mcGuide|mcPublish/);
  }
});
