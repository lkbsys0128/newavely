import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load=appModuleLoader();
const {prepareScript,assembleScript}=load("src/lib/worship-script-ai.ts");
const {scriptIssue,hostFields}=load("src/lib/worship-mc.ts");
const day="2026-12-27";
const sermon={title:"시작되는 새로운 삶",passage:"마태복음 2:1–12"};
const notice=(title,body)=>({phase:"start",title,body});
const rows=[
  notice("예배 환영","환영합니다."),
  notice("새가족 등록","- 오늘 예배에 처음 오신 분들과 등록해주신 새가족분들은 예배 후 뒤쪽 웰컴팀 표시 장소로 와주시기 바랍니다\n- 처음 오신 분은 목사님과, 등록하신 새가족 분들은 팀장님과 새가족 만남을 갖고 돌아가시면 감사하겠습니다"),
  notice("새가족 환영","-지난주 뉴웨이브에 등록해주신분들이 계십니다.\n(박예시, 최가명)"),
  notice("송구영신예배","- 12월 31일 저녁7시, 9시 본당에서 송구영신예배가 드려집니다.\n- 2026년 마지막을 예배로 마무리하는 뉴웨이브가 되기를 바랍니다."),
  notice("MT","- 1월 8-9일 빌딩2 에서 MT를 진행할 예정입니다.\n- RSVP 아직 안 하신분들은 신청해주시기 바랍니다."),
  notice("새로운 순배정","- 다음주일 새로운 순배정이 발표될 예정입니다.\n- 오늘 마지막 순원들과 함께 즐거운 순모임 되시길 바랍니다."),
  notice("찬양 전환","함께 찬양합니다."),
];

const spoken=[
  "오늘 처음 오신 분들과 새로 등록하신 분들께 안내드립니다.\n예배 후 뒤쪽에 웰컴팀 표시가 있는 곳으로 와 주세요.\n처음 오신 분은 목사님과, 등록하신 분은 팀장님과 짧게 인사를 나누시면 됩니다.",
  "지난주 뉴웨이브에 새로 등록하신 분들을 소개하겠습니다.",
  "12월 31일 저녁 7시와 9시, 본당에서 송구영신예배를 드립니다.\n2026년의 마지막 날을 함께 예배로 마무리하면 좋겠습니다.",
  "1월 8-9일에는 빌딩2에서 뉴웨이브 MT가 열립니다.\n함께하실 분들 중 아직 RSVP를 하지 않으신 분은 신청해 주세요.",
  "다음 주일에 새로운 순 배정을 발표합니다.\n오늘은 지금의 순원들과 함께하는 마지막 순모임입니다.\n서로에게 고마웠던 일 한 가지씩 나눠 보시면 어떨까요?",
];
const plan=prepareScript(day,"v1",sermon,rows);
const reply={greeting:"우리도 예수님을 바라보며 새롭게 시작해요!",warnings:[],
  items:spoken.map((text,i)=>({id:String(i+2),text,warnings:[]}))};

test("builds one spoken draft in sheet order, reattaches private names locally and passes publication checks",()=>{
  assert.deepEqual([...plan.input.items.map(r=>r.mode)],["visit","welcome","notice","notice","notice"]);
  assert.doesNotMatch(JSON.stringify(plan.input),/박예시|최가명/);
  const draft=assembleScript(plan,{...reply,items:[...reply.items].reverse()},rows);
  assert.ok(draft);
  assert.equal(scriptIssue(draft.host,draft.text,rows),undefined);
  assert.match(draft.text,/박예시, 최가명 형제자매님들입니다.\n따뜻한/);
  assert.equal(draft.text.split("박예시").length,2);
  assert.ok(draft.text.includes(reply.greeting));
  for(const line of spoken) assert.ok(draft.text.includes(line));
  assert.doesNotMatch(draft.text,/먼저, -|다음으로, -|오늘 ‘/);
  const privatePlan=prepareScript(day,"v1",sermon,[...rows,notice("안내","박예시 인도"),notice("문의","연락처 someone@example.org")]);
  assert.doesNotMatch(JSON.stringify(privatePlan.input),/박예시|최가명|example.org/);
});

test("invalid drafts are rejected, never silently represented as AI output",()=>{
  for(const invalid of [
    {...reply,warnings:["check"]},{...reply,items:reply.items.slice(1)},
    {...reply,greeting:"오늘 ‘시작되는 새로운 삶’의 은혜를 함께 나눠요"},
    {...reply,items:[reply.items[1],...reply.items.slice(1)]},
  ]) assert.equal(assembleScript(plan,invalid,rows),null);
  for(const [i,bad] of [[2,"9시"],[3,"빌딩2"],[3,"RSVP"],[4,"다음 주일"],[0,"뒤쪽"]]) {
    const changed=structuredClone(reply);
    changed.items[i].text=spoken[i].replace(bad,"다른");
    assert.equal(assembleScript(plan,changed,rows),null,bad);
  }
  for(const text of ["- "+spoken[2],plan.input.items[2].body]){
    const changed=structuredClone(reply);
    changed.items[2].text=text;
    assert.equal(assembleScript(plan,changed,rows),null);
  }
});

test("server action gates approval and quota, uses server data and drops a stale response without saving",async()=>{
  let managedReads=0, revision=0, approved=false, revoked=false, changed=false, blocked=false, during=()=>{},calls=0,claims=0,reads=0;
  const rpc=async name=>{
    if(name==="claim_worship_edit") {claims++;return blocked?{error:{message:"rate_limit"}}:{data:true};}
    assert.equal(name,"worship_week");
    return {data:{editor:!revoked,canImport:true,advertisementsConfirmed:approved,sermonInfo:sermon,
      basis:{script:"v1"},materials:{digest:"current",managedAds:revision>0},tasks:revision ? {script:{revision}} : {}}};
  };
  const loadAction=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"editor"},supabase:{rpc}})},
    "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
    "./worship-music":{},"@/lib/worship-music":{},"@/lib/bulletin-worship-sync-server":{},
    "@/lib/worship-sources":{withLinks:week=>week,
      effectiveAnnouncements:async()=>{managedReads++;return {digest:"current",rows};},
      announcements:async()=>{reads++;return {digest:changed?"stale":"current",rows};}},
    "@/lib/bulletin-generation-server":{generateWorshipScript:async input=>{
      calls++;assert.equal(JSON.stringify(input),JSON.stringify(plan.input));during();return reply;
    }},
  }});
  const {hostDraft}=loadAction("src/app/worship/actions.ts");
  const run=()=>hostDraft(day,"current",{...hostFields(day),title:"private",instructions:"secret",source:"v1"},"all","private draft",{kind:"script"});
  assert.equal((await run()).error,"wwCheckAds");
  assert.equal(reads,0);
  approved=true;
  assert.ok((await run()).text.includes(spoken[0]));
  assert.equal(calls,1);
  assert.equal(claims,1);
  blocked=true;
  assert.equal((await run()).error,"mcLimit");
  assert.equal(calls,1);
  blocked=false;
  during=()=>{changed=true;};
  assert.equal((await run()).error,"wwSheetChanged");
  changed=false;
  during=()=>{revoked=true;};
  assert.equal((await run()).error,"wwChanged");
  revoked=false;
  during=()=>{throw new Error("not_configured");};
  assert.equal((await run()).error,"mcAiUnavailable");
  const regenerate=()=>hostDraft(day,"old",{...hostFields(day),source:"old"},"all","",{kind:"script",revision:2});
  const before=claims;
  revision=2;
  approved=false;
  assert.equal((await regenerate()).error,"wwCheckAds");
  approved=true;
  revision=3;
  assert.equal((await regenerate()).error,"wwConflict");
  assert.equal(claims,before);
  revision=2;
  during=()=>{};
  const latest=await regenerate();
  assert.equal(managedReads,2);
  assert.equal(latest.week.materials.digest,"current");
  assert.equal(latest.host.source,"v1");
  assert.ok(latest.text.includes(spoken[0]));
  during=()=>{revision++;};
  assert.equal((await regenerate()).error,"wwChanged");
  revision=2;
  during=()=>{approved=false;};
  assert.equal((await regenerate()).error,"wwChanged");
});
