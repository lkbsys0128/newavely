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

test("an assigned host can edit this draft but cannot publish, run AI or restore history",()=>{
  const initial = {...week,editor:false,canImport:false,dutySteps:["script"],editableSteps:["script"],
    overviewTeams:[],tasks:{script:{...draft,revision:1,assignee:"",note:""}}};
  const $ = render(WorshipBoard,{initial,current:day,task:"script"});
  assert.equal($("button:contains('mcEdit')").length,1);
  assert.match($("form").text(),/mcAwaitingPublication/);
  assert.doesNotMatch($("form").text(),/mcDraftAiStatus|mcDraftOnly/);
  assert.doesNotMatch($("body").text(),/mcHistory|mcPublish|mcWrite|mcRefreshAds/);
  assert.equal(render(WorshipBoard,{initial:{...initial,editableSteps:[]},current:day,task:"script"})("form").length,0);
});

test("announcement approval is separate from permission to publish a saved script",()=>{
  for (const manager of [true,false]) {
    const limited={...week,editor:manager,editableSteps:["script"],canImport:false};
    const saved=editor({week:limited});
    assert.equal(saved("small:contains('mcAwaitingPublication')").length,1);
    assert.doesNotMatch(saved("body").text(),/mcDraftAiStatus|mcDraftOnly|mcReadyToReview|mcPublish/);
    const changed=editor({week:limited,clean:false});
    assert.match(changed("body").text(),/mcUnsaved.*mcDraftOnly/);
    assert.doesNotMatch(changed("body").text(),/mcAwaitingPublication|mcDraftAiStatus/);
    const pending=editor({week:{...limited,advertisementsConfirmed:false},draft:{
      ...draft,host:{...host,source:"draft:0:v1"}
    }});
    assert.match(pending("body").text(),/mcDraftAiStatus/);
    assert.doesNotMatch(pending("body").text(),/mcAwaitingPublication|mcPublish/);
    assert.doesNotMatch(editor({week:{...limited,basis:{script:"v2"}}})("body").text(),/mcAwaitingPublication/);
  }
  assert.match(editor()("body").text(),/mcReadyToReview/);
});

test("confirmed announcements open directly in the script without setup or manual fields",()=>{
  const preview=[{phase:"start",title:"모임",body:"- 이번 주 수요일 오후 7시에 만납니다"}];
  const $ = render(WorshipBoard,{initial:week,current:day,task:"script",preview});
  assert.equal($("h1").text(),"wwScriptText");
  assert.equal($("ol li").length,0);
  assert.equal($("button[aria-controls=prep-script]").length,0);
  assert.match($("article").text(),/할렐루야![\s\S]+먼저, 모임 안내입니다\.이번 주 수요일 오후 7시에 만납니다\./);
  assert.equal($("form input,form textarea,form button[type=submit]").length,0);
  assert.doesNotMatch($("form").text(),/mcSetup|mcGuide|mcMake|mcLists|mcRange|mcPray|mcPublish|mcAssist/);
  assert.match($("form").text(),/mcWrite.*mcBasic.*mcUseBasic/);
  for (const overrides of [{advertisementsConfirmed:false},{canImport:false},{materials:{sheetError:true}}]) {
    const pending=render(WorshipBoard,{initial:{...week,...overrides},current:day,task:"script",preview});
    assert.doesNotMatch(pending("form").text(),/mcCopy|mcUseBasic|수요일/);
    assert.equal(pending("button:contains('mcWrite')").length,overrides.advertisementsConfirmed===false?1:0);
  }
});

test("only saved drafts offer direct publication; unsaved drafts require saving first",()=>{
  const reviewed = editor();
  assert.equal(reviewed("button:contains('mcPublish'):not([disabled])").length,1);
  assert.equal(reviewed("label:contains('mcConfirm')").length,0);
  assert.equal(reviewed("details button:contains('mcPublish')").length,0);
  assert.equal(reviewed("details button:contains('mcRewrite')").length,1);
  assert.doesNotMatch(reviewed("body").text(),/mcSetup|mcGoReview|mcAssist|mcEditShare/);
  for (const props of [{week:{...week,advertisementsConfirmed:false}}, {clean:false}, {current:false},
    {week:{...week,canImport:false}}, {week:{...week,basis:{script:"v2"}}}, {draft:{...draft,script:"미정"}}]) {
    assert.equal(editor(props)("button:contains('mcPublish')").length,0);
  }
  assert.equal(editor({clean:false})("button:contains('mcSave'):not(:contains('mcSaveAndPublish'))").length,1);
  assert.equal(editor({clean:false})("button:contains('mcSaveAndPublish')").length,1);
  const unsaved=editor({saved:false});
  assert.equal(unsaved("button:contains('mcRewrite')").length,1);
  assert.equal(unsaved("button:contains('mcPublish')").length,1);
  assert.equal(unsaved("dialog,button:contains('mcRead'),button:contains('mcRehearse')").length,0);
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

test("editors can regenerate after saving and publishing, only with an approved source",()=>{
  assert.equal(editor()("button:contains('mcRewrite')").length,1);
  const initial={...week,tasks:{script:{...draft,state:"done",basis:"v1",revision:3,
    at:"2027-01-03T03:00:00Z",published:draft.script}}};
  const page=overrides=>render(WorshipBoard,{initial:{...initial,...overrides},current:day,task:"script"});
  const published=page({});
  for (const view of [published,editor(),editor({saved:false})]) {
    assert.equal(view("label:contains('mcOverwrite') input[type=checkbox]:not(:checked)").length,1);
    assert.doesNotMatch(view("button").text(),/mcOverwriteAction/);
  }
  assert.equal(published("button:contains('mcRead')").length,1);
  assert.equal(published("button:contains('mcRewrite')").length,1);
  const changed=page({basis:{script:"v2"}});
  assert.match(changed("form").text(),/mcNewBasis.*mcRewrite/);
  assert.equal(changed("button:contains('mcRead')").length,0);
  const pending=page({advertisementsConfirmed:false,materials:{managedAds:true}});
  assert.match(pending("form").text(),/mcWaitReapproval/);
  assert.doesNotMatch(pending.html(),/mcRewrite|mcRead/);
  assert.doesNotMatch(page({editor:false}).html(),/mcRewrite|mcOverwrite/);
  assert.doesNotMatch(pending.html(),/mcOverwrite/);
});

test("source fallback labels stay in the review UI and map to opening and closing paragraphs",()=>{
  const {ScriptText}=load("src/app/worship/script-reader.tsx");
  const text="환영\n\n인사\n\n1. MT\n신청해 주세요.\n\n[예배 후 광고]\n\n1. 주차 안내\n북쪽 주차장입니다.";
  const issues=[{index:1,reason:"mcInvalidLine"},{index:4,reason:"mcSourceMismatch"}];
  const $=render(ScriptText,{text,issues});
  assert.match($("[data-fallback='1']").text(),/mcInvalidLine.*인사/);
  assert.match($("[data-fallback='4']").text(),/mcSourceMismatch.*주차 안내/);
  assert.equal($("section:contains('MT') small").length,0);
  const final=render(ScriptText,{text});
  assert.doesNotMatch(final.html(),/mcInvalidLine|mcSourceMismatch|data-fallback/);
});

test("the reader keeps full-script navigation, separate phase copies and accessible full-screen controls",()=>{
  const {ScriptText,ScriptReader}=load("src/app/worship/script-reader.tsx");
  const text="환영합니다.\n\n[예배 후 광고]\n\n광고를 시작합니다.";
  const read=render(ScriptText,{text,allowCopy:true});
  assert.equal(read("[data-script-phase=start]").attr("aria-pressed"),"true");
  assert.equal(read("[data-script-phase=end]").is(":disabled"),false);
  assert.equal(read("[data-script-phase=all]").length,1);
  assert.equal(read("[role=group]").length,1);
  assert.equal(read("button[aria-label=mcCopy]").length,2);
  assert.equal(read("[hidden] button[aria-label=mcCopy]").length,1);
  assert.match(read("[hidden]").text(),/광고를 시작합니다/);
  const review=render(ScriptText,{text,issues:[]});
  assert.equal(review("[data-script-phase=all],button[aria-label=mcCopy]").length,0);
  assert.equal(review("button[aria-label=mcCopyAll]").length,0);
  const approved=render(ScriptText,{text,issues:[],allowCopy:true});
  for (const action of ["mcCopySection","mcCopyAll"]) {
    assert.equal(approved("button[aria-label="+action+"]").length,2);
    assert.equal(approved("[hidden] button[aria-label="+action+"]").length,1);
  }
  const single=render(ScriptText,{text:"환영합니다."});
  assert.equal(single("[data-script-phase=end]:disabled").length,1);
  assert.equal(single("[data-script-phase=all]").length,0);
  const reader=render(ScriptReader,{text});
  assert.equal(reader("dialog button[aria-label=uiScriptTextSize]").attr("aria-pressed"),"false");
  assert.equal(reader("dialog button[aria-label=mcReaderClose]").length,1);
});

test("a saved draft offers publish immediately and points to the rejected section",()=>{
  const initial={...week,tasks:{script:{...draft,basis:"v1",revision:3,at:"2027-01-03T03:00:00Z"}}};
  const $=render(WorshipBoard,{initial,current:day,task:"script"});
  assert.equal($("button:contains('mcPublish'):not([disabled])").length,1);
  assert.equal($("button:contains('mcSave')").length,0);
  assert.doesNotMatch($("body").text(),/mcGuide|mcSources|mcEditShare|mcGoReview|mcSetup/);
  const problem=editor({error:"mcFacts",position:{phase:"start",number:1}});
  assert.match(problem("[role=alert]").text(),/1\. 모임.*mcFacts/);
  const mismatch=editor({error:"mcNames",position:{phase:"start",number:1}});
  assert.match(mismatch("[role=alert]").text(),/1\. 모임.*mcEditNames/);
  assert.equal(mismatch("button:contains('mcPublishAsIs'):not([disabled])").length,1);
  assert.doesNotMatch(editor({week:{...week,canImport:false},error:"mcNames"})("body").text(),/mcPublishAsIs|mcReviewPublish|mcEditNames/);
});

test("a saved legacy skip can be reviewed in place, not when stale, incomplete or unauthorized",()=>{
  const skipped={...draft,script:draft.script.replace(/1\. 모임\n[\s\S]*?(?=\n\n)/,"1. 모임\n스킵")};
  const view=props=>editor({draft:skipped,...props})("button:contains('mcPublishAsIs'):not([disabled])").length;
  assert.equal(view({}),1);
  assert.equal(view({draft:{...skipped,script:skipped.script.replace("스킵","[생략]")}}),1);
  for (const props of [{current:false},{clean:false},{week:{...week,editor:false}},{week:{...week,canImport:false}},
    {week:{...week,advertisementsConfirmed:false}},{week:{...week,basis:{script:"v2"}}},
    {draft:{...skipped,script:skipped.script+"\n[확인 필요]"}}]) assert.equal(view(props),0);
});

test("manual editing keeps the whole script together and separates drafting from publication",()=>{
  const manual={...draft,host:{...host,manual:true},script:"할렐루야! 안녕하세요.\n\n7. 다른 광고\n내일 오후 8시에 만나요."};
  const live={...manual,state:"done",basis:"v1",published:manual.script};
  const form=editor({week:{...week,tasks:{script:live}},draft:live});
  assert.equal(form("textarea[aria-label=mcRaw]").text(),manual.script);
  assert.equal(form("textarea[aria-label=mcRaw]").attr("maxlength"),"30000");
  assert.equal(editor({draft:manual})("button:contains('mcPublish')").length,1);
  for (const script of ["다른 인사", "할렐루야!  ", "할렐루야! [확인 필요: 광고 명단]"]) {
    assert.equal(editor({draft:{...manual,script}})("button:contains('mcPublish')").length,0);
  }
  const restricted=editor({week:{...week,canImport:false},draft:manual});
  assert.equal(restricted("button:contains('mcEdit')").length,1);
  assert.doesNotMatch(restricted("body").text(),/mcPublish|mcRewrite/);
  const blank=editor({draft:{state:"todo",note:"",assignee:""}});
  assert.equal(blank("button:contains('mcManualStart')").length,1);
  const pending=editor({week:{...week,advertisementsConfirmed:false},draft:manual});
  assert.match(pending("button").text(),/mcEditAgain/);
  assert.doesNotMatch(pending("button").text(),/mcPublish|mcOverwriteAction/);
  assert.equal(pending("button:contains('mcRewrite')").length,1);
});

test("editing a published script offers a confirmed save and publish only to current publishers",()=>{
  const live={...draft,state:"done",basis:"v1",published:draft.script};
  const edited={...draft,host:{...host,manual:true},script:"할렐루야! 함께 예배드려요."};
  const form=editor({week:{...week,tasks:{script:live}},draft:live});
  assert.equal(form("button:contains('mcSaveAndPublish'):not([disabled])").length,0);
  for (const props of [{},{current:false},{week:{...week,editor:false}},{week:{...week,canImport:false}},
    {week:{...week,advertisementsConfirmed:false}}, {week:{...week,basis:{script:"new"}}},
    {draft:{...edited,script:"다른 인사"}},{draft:{...edited,script:"할렐루야! [확인 필요]"}}]) {
    const view=editor({draft:edited,clean:false,...props});
    assert.equal(view("button:contains('mcSaveAndPublish')").length,Object.keys(props).length?0:1);
  }
});

test("managed drafts offer private preparation and comparison without the sheet or release controls",()=>{
  const pending={...week,advertisementsConfirmed:false,sourceRevision:5,materials:{managedAds:true,sheetError:true}};
  for (const canImport of [true,false]){
    const props={initial:{...pending,canImport},current:day,task:"script",preview:[{phase:"start",title:"비공개 모임",body:"오늘 오후 5시"}]};
    const first=render(WorshipBoard,props);
    assert.match(first("form").text(),/mcBasicDraft/);
    assert.doesNotMatch(first("form").text(),/mcPublish|mcCopy|비공개 모임/);
    assert.equal(first("button:contains('mcWrite')").length,canImport?1:0);
    const saved=editor({week:props.initial,draft:{...draft,host:{...host,source:"draft:5:v1"}}});
    assert.match(saved("body").text(),/변경된 광고 비교/);
    assert.doesNotMatch(saved("button").text(),/mcPublish|mcCopy|mcOverwriteAction/);
    assert.equal(saved("button:contains('mcRewrite')").length,canImport?1:0);
  }
});

test("a saved or stale draft exposes a dedicated greeting edit without requiring full regeneration",()=>{
  const old={...hostFields(day),source:"before-sermon"};
  const withPlaceholder={...draft,host:old,script:createScript([{phase:"start",title:"모임",body:"수요일 오후 3시"}],old)};
  const view=props=>editor({draft:withPlaceholder,...props});
  assert.equal(view({})("button:contains('mcGreetingOnly')").length,1);
  assert.equal(view({week:{...week,sermonInfo:null}})("button:contains('mcGreetingOnly')").length,1);
  assert.equal(view({week:{...week,canImport:false}})("button:contains('mcGreetingOnly')").length,0);
  assert.equal(view({current:false})("button:contains('mcGreetingOnly')").length,0);
  assert.equal(view({clean:false})("button:contains('mcSave')").length,1);
  assert.equal(view({clean:false})("button:contains('mcPublish')").length,0);
});

test("review navigation separates restarted numbering and opens the first affected phase",()=>{
  const {ScriptText,ReviewFlags}=load("src/app/worship/script-reader.tsx");
  const text="환영\n\n회중 인사\n\n2. 사경회\n먼저, 메모\n\n[예배 후 광고]\n\n안내\n\n1. 전출 안내\n먼저, 인사";
  const issues=[{index:5,reason:"mcReviewFarewell"},{index:2,reason:"mcReviewSpeech"}];
  const $=render(ScriptText,{text,issues});
  assert.deepEqual($("aside details div strong").toArray().map(node=>$(node).text()),["mcStart","mcEnd"]);
  assert.deepEqual($("aside details div button span").toArray().map(node=>$(node).text()),["2. 사경회","1. 전출 안내"]);
  assert.equal($("[data-script-phase] span").text(),"11");
  assert.match($("[data-fallback=2]").text(),/mcReviewSpeech.*mcNextFlag/);
  assert.match($("[data-fallback=5]").text(),/mcReviewFarewell.*mcBackToFlags/);
  const endOnly=render(ScriptText,{text,issues:issues.slice(0,1)});
  assert.equal(endOnly("[data-script-phase=end]").attr("aria-pressed"),"true");
  const comparison=render(ReviewFlags,{text,issues});
  assert.equal(comparison("details[open] p").length,2);
  assert.equal(comparison("button").length,0);
  assert.equal(render(ScriptText,{text})("aside,[data-fallback]").length,0);
});
