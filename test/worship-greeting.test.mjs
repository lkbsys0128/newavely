import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {appModuleLoader} from "./helpers/load-app-module.mjs";

const load=appModuleLoader();
const {hostFields,draftFromAnnouncements,sermonGreetingPlaceholder,greeting,publicationIssue}=load("src/lib/worship-mc.ts");
const {applyScriptGreeting,greetingTarget,sameGreetingAds}=load("src/lib/worship-greeting.ts");
const {scriptAdsSource,scriptSource}=load("src/lib/worship-materials.ts");
const day="2027-01-03";
const digest="a".repeat(64);
const sermon={title:"서로 사랑하기",passage:"요한복음 13:34"};
const topic="주님의 사랑으로 서로를 섬겨요!";
const rows=[
  {phase:"start",title:"모임",body:"오늘 오후 3시 본당에 모입니다."},
  {phase:"start",title:"새가족 환영",body:"지난주 뉴웨이브에 등록하신 분들을 환영합니다.\n(김가명, 이예시)"},
  {phase:"end",title:"순모임 안내",body:"예배 후 각 순에서 만나요."},
];
const makeWeek=(confirmed=true,managed=true)=>({day,editor:true,canImport:true,sermonInfo:sermon,advertisementsConfirmed:confirmed,
  basis:{script:"new-basis"},sourceRevision:5,materials:{managedAds:managed,...(confirmed||!managed?{digest}:{sheetError:true})},
  tasks:{script:{revision:2,state:"review"}}});
const initial=(week,source=scriptSource(week))=>draftFromAnnouncements(rows,{...hostFields(day),source,adsSource:scriptAdsSource(week)},"all","",week.advertisementsConfirmed);

test("exactly one opening line is patched, preserving all manual text, spacing, rosters, and closing notices",()=>{
  const week=makeWeek();
  const old=initial(week,"old-basis");
  const host={...old.host,manual:true};
  const manual=old.text.replace("오후 3시 본당에 모입니다.","오후 3시 본당에서 만나겠습니다!").replace(/\n/g,"\r\n")+"\r\n\r\n";
  const updated=applyScriptGreeting(week,manual,host,topic,sameGreetingAds(week,host));
  assert.equal(updated.text,manual.replace(greeting(old.host),greeting({...host,...sermon,greeting:topic})));
  assert.deepEqual(JSON.parse(JSON.stringify(updated.host)),{...host,...sermon,greeting:topic,source:scriptSource(week)});
  assert.equal(updated.needsAdsReview,false);
  assert.equal(publicationIssue(updated.host,updated.text,rows),undefined);
  const legacy=manual.replace(greeting(old.host),sermonGreetingPlaceholder);
  assert.equal(applyScriptGreeting(week,legacy,host,topic,true).text,updated.text);
  const again=applyScriptGreeting(week,updated.text,updated.host,"서로를 사랑으로 환영해요!",true);
  assert.equal(again.text,updated.text.replace(updated.after,again.after));
  assert.equal(greetingTarget(manual.replace(greeting(old.host),"직접 작성한 다른 인사")),undefined);
  assert.equal(greetingTarget(manual.replace(greeting(old.host),greeting(old.host)+"\n"+greeting(old.host))),undefined);
  assert.equal(greetingTarget("할렐루야!\n\n1. 모임\n"+sermonGreetingPlaceholder),undefined);
});

test("sermon versions do not stale independently tracked ads; changed ads never become reviewed automatically",()=>{
  for (const confirmed of [true,false]) {
    const week=makeWeek(confirmed);
    const old=initial(week,confirmed?"old-basis":"draft:5:old-basis");
    assert.ok(sameGreetingAds(week,old.host));
    const changed=confirmed?{...week,materials:{...week.materials,digest:"b".repeat(64)}}:{...week,sourceRevision:6};
    changed.basis={script:"changed-basis"};
    assert.equal(sameGreetingAds(changed,old.host),false);
    const updated=applyScriptGreeting(changed,old.text,old.host,topic,false);
    assert.equal(updated.host.source,old.host.source);
    assert.equal(updated.host.adsSource,old.host.adsSource);
    assert.equal(updated.needsAdsReview,true);
    assert.equal(updated.text,old.text.replace(greeting(old.host),updated.after));
  }
});

test("server greeting regeneration uses one explicitly claimed request, only verified sermon fields, and no writes",async()=>{
  for (const scenario of ["confirmed","pending","legacy-confirmed","legacy-pending","stale-ads","no-sermon","quota","revoked","changed-sermon","changed-ad","changed-script","unsafe-model","unsafe-sermon","legacy-live-change","no-target","no-access","anon"]) {
    const confirmed=!["pending","legacy-pending"].includes(scenario);
    const managed=scenario!=="legacy-live-change";
    const week=makeWeek(confirmed,managed);
    const old=initial(week,confirmed?"old-basis":"draft:5:old-basis");
    if(scenario==="legacy-confirmed"){
      delete old.host.adsSource;
      old.host.source=createHash("md5").update(`["${day}", null, "${digest}"]`).digest("hex");
    }
    if(scenario==="legacy-pending") delete old.host.adsSource;
    if(scenario==="stale-ads") old.host.adsSource="approved:old-digest";
    if(scenario==="no-sermon") week.sermonInfo=null;
    if(scenario==="no-access") week.canImport=false;
    if(scenario==="unsafe-sermon") week.sermonInfo={...sermon,title:"김가명 상담"};
    let calls=0,claims=0,liveReads=0;
    const rpc=async(name,args)=>{
      if(name==="worship_week") return {data:structuredClone(week)};
      if(name==="read_weekly_announcements") return {data:{day,revision:3,approved:false,rows:rows.map(row=>({...row,url:"",category:""}))}};
      if(name==="claim_worship_edit" || name==="claim_worship_draft_edit"){
        claims++;
        assert.deepEqual(JSON.parse(JSON.stringify(args)),confirmed?{p_day:day,p_basis:scriptSource(week)}:{p_day:day,p_source:scriptSource(week),p_revision:2});
        return scenario==="quota"?{error:{message:"rate_limit"}}:{data:null};
      }
      throw Error("unexpected RPC "+name);
    };
    const mocked=appModuleLoader({mocks:{
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:scenario==="anon"?null:{id:"editor"},supabase:{rpc}})},
      "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
      "@/lib/worship-sources":{withLinks:w=>w,effectiveAnnouncements:async()=>({digest,rows}),
        announcements:async()=>({digest:++liveReads>1&&scenario==="legacy-live-change"?"new":digest,rows})},
      "@/lib/bulletin-generation-server":{rewriteWorshipItem:async(value)=>{
        calls++;
        assert.deepEqual(JSON.parse(JSON.stringify(value)),{day,kind:"greeting",title:sermon.title,passage:sermon.passage,instructions:""});
        if(scenario==="revoked")week.editor=false;
        if(scenario==="changed-ad"){week.sourceRevision++;week.materials.digest="b".repeat(64);week.basis.script="newer";}
        if(scenario==="changed-sermon")week.sermonInfo={...sermon,title:"새로운 말씀"};
        if(scenario==="changed-script")week.tasks.script.revision++;
        return {text:scenario==="unsafe-model"?"김가명님께 연락해요":topic,warnings:[]};
      }},
    }});
    const {regenerateScriptGreeting}=mocked("src/app/worship/script-greeting.ts");
    const text=scenario==="no-target"?old.text.replace(greeting(old.host),"다른 인사"):old.text;
    const result=await regenerateScriptGreeting({day,revision:2,text,host:old.host});
    if(["confirmed","pending","legacy-confirmed","legacy-pending","stale-ads"].includes(scenario)){
      assert.ok(result.text,scenario);
      assert.equal(result.text,text.replace(greeting(old.host),result.after));
      assert.equal(result.host.greeting,topic);
      assert.equal(result.needsAdsReview,scenario==="stale-ads");
      assert.equal(result.host.source,scenario==="stale-ads"?old.host.source:scriptSource(week));
      assert.equal(calls,1);
      assert.equal(claims,1);
    } else {
      assert.ok(result.error,scenario);
      assert.equal(result.text,undefined,scenario);
      if(["no-sermon","quota","no-target","unsafe-sermon","no-access","anon"].includes(scenario)) assert.equal(calls,0,scenario);
    }
  }
});
