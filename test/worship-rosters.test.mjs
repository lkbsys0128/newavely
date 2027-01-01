import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { announcementRosters } = load("src/lib/worship-rosters.ts");
const { hostFields, draftFromAnnouncements, scriptIssue, matchesAnnouncementRoster } = load("src/lib/worship-mc.ts");
const day = "2027-01-03";
const host = {...hostFields(day,{title:"감사",passage:"시 100편"}),source:"v1"};
const closing = (title, body) => ({ phase: "end", title, body });
const opening = {phase:"start",title:"새가족 환영",body:"지난주 등록한 분들을 환영합니다.\n(박예시, 최가명)"};
const rows = [
  opening,
  closing("1월 생일 축하", "• 명단：김예시 형제님ㆍ이가명 자매\r\n생일자: 김예시\n장소: 본당"),
  closing("새 가족 안내", "- 등록 새가족: 이새봄\n새가족 과정 수료자: 한가온님\n웰컴팀을 찾아주세요."),
  closing("1월 성경 통독 안내\n\n12월 완독자: 오예시, 안가명","1월 통독: 창세기"),
];

test("confirmed sheet names replace old entries and stay in the correct phase without a second request",()=>{
  const draft=draftFromAnnouncements(rows,{...host,birthdays:"지난명단"},"all","",true);
  assert.equal(draft.host.birthdays,"김예시, 이가명");
  assert.equal(draft.host.guests,"이새봄");
  assert.equal(draft.host.graduates,"한가온");
  assert.equal(draft.host.readers,"오예시, 안가명");
  const [start,end]=draft.text.split("[예배 후 광고]");
  assert.match(start,/박예시, 최가명 형제자매님들입니다/);
  assert.doesNotMatch(end,/박예시|최가명|지난명단/);
  for(const name of ["김예시","이가명","이새봄","한가온","오예시","안가명"]) assert.equal(end.split(name).length,2);
  assert.match(end,/생일 축하[\s\S]*새가족 환영[\s\S]*성경 통독/);
  assert.match(end,/장소는 본당입니다/);
  assert.match(end,/웰컴팀을 찾아주세요/);
  assert.match(end,/1월 성경 통독 범위는 창세기입니다\.\n지난달 통독/);
  assert.doesNotMatch(end,/안내 안내/);
  assert.equal(scriptIssue(draft.host,draft.text,rows),undefined);
  assert.equal(matchesAnnouncementRoster({...draft.host,guests:"수정됨"},rows),false);
  assert.equal(draftFromAnnouncements(rows,draft.host,"start",draft.text,true).text,draft.text);
  const pending=draftFromAnnouncements(rows,host,"all","",false);
  assert.doesNotMatch(JSON.stringify(pending),/김예시|이새봄|오예시|박예시/);
  assert.equal(pending.text.match(/확인 필요/g).length,5);
  assert.doesNotMatch(pending.text,/안내 안내/);
  assert.equal(draftFromAnnouncements(rows,{...host,closing:false},"all","",true).text.includes("이새봄"),false);
});

test("monthly reading labels in title or body are distinct from the reading range and gifts",()=>{
  for (const label of ["12월 완독","12월 통독 완료","통독 완료자","완독자"]) {
    const {roster}=announcementRosters([closing("성경 통독 안내","1월 통독: 창세기, 출애굽기\n- "+label+": 이가명, 김예시\n- 완독자 선물: 상품권")],true);
    assert.equal(roster.readers,"이가명, 김예시");
  }
});

test("no guesses from unlabelled prose, unrelated categories, invalid or oversize lists",()=>{
  const {roster}=announcementRosters([
    closing("행사 안내","생일자: 김예시"),closing("생일 및 새가족","명단: 김예시"),
    closing("생일 축하","새가족: 이가명\n김예시를 축하합니다.\n담당: 최가명"),
    closing("일대일 수료식","명단: 박예시"),opening,
  ],true);
  assert.ok(Object.values(roster).every(v=>!v));
  for(const value of ["확인중","미정","1월 3일","A. Example","김예시(담당)",Array.from({length:105},(_,i)=>"가"+String.fromCharCode(0xac00+i)).join(",")]) {
    const draft=draftFromAnnouncements([opening,closing("새가족 등록","명단: 이가명, "+value)],host,"all","",true);
    assert.equal(draft.host.guests,"");
    assert.match(draft.text,/확인 필요/);
    assert.ok(scriptIssue(draft.host,draft.text));
  }
});

function setup() {
  const week={editor:true,canImport:true,advertisementsConfirmed:true,materials:{digest:"digest",managedAds:false},basis:{script:"v1"}};
  const state={week,user:{id:"editor"},digest:"digest",reads:[],checks:0};
  const rpc=async(name,params)=>{
    assert.equal(name,"worship_week");
    assert.equal(params.p_day,day);
    state.checks++;
    return {data:week};
  };
  const source=kind=>async date=>{
    state.reads.push([kind,date]);
    state.afterRead?.();
    return {digest:state.digest,rows};
  };
  const loadAction=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:state.user,supabase:{rpc}})},
    "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
    "./worship-music":{},"@/lib/worship-music":{},"@/lib/bulletin-worship-sync-server":{},"@/lib/bulletin-generation-server":{},
    "@/lib/worship-sources":{announcements:source("sheet"),effectiveAnnouncements:source("managed")},
  }});
  const {hostDraft}=loadAction("src/app/worship/actions.ts");
  state.read=(date=day,digest="digest",source="v1")=>hostDraft(date,digest,{...host,source},"all","");
  state.auto=()=>hostDraft(day,"digest",{...host,closing:false,prayer:true,range:"지난 범위",greeting:"이전인사"},"all","",undefined,true);
  return state;
}

test("denied, stale or wrong-week actions do not fetch names",async()=>{
  const state=setup();
  state.user=null;
  assert.equal((await state.read()).error,"wwForbidden");
  state.user={id:"editor"};
  assert.equal((await state.read("2026-12-27")).error,"wwError");
  for(const args of [[day,"stale"],[day,"digest","old"]]) assert.equal((await state.read(...args)).error,"wwCheckAds");
  for(const key of ["editor","canImport"]){
    state.week[key]=false;
    assert.equal((await state.read()).error,"wwCheckAds");
    state.week[key]=true;
  }
  for(const key of ["sheetPending","sheetError"]){
    state.week.materials[key]=true;
    assert.equal((await state.read()).error,"wwCheckAds");
    state.week.materials[key]=false;
  }
  assert.deepEqual(state.reads,[]);
});

test("only the approved source feeds the draft, with one fetch between two access checks",async()=>{
  const state=setup();
  for(const managed of [false,true]){
    state.week.materials.managedAds=managed;
    assert.equal((await state.read()).host.guests,"이새봄");
  }
  assert.deepEqual(state.reads,[["sheet",day],["managed",day]]);
  assert.equal(state.checks,4);
  state.week.advertisementsConfirmed=false;
  assert.doesNotMatch(JSON.stringify(await state.read()),/김예시|이새봄|오예시|박예시/);
});

test("no names after a change of source, access, approval or script during retrieval",async()=>{
  for(const change of [
    state=>{state.digest="new";},state=>{state.week.editor=false;},
    state=>{state.week.advertisementsConfirmed=false;},state=>{state.week.basis.script="v2";},
    state=>{state.week.materials.managedAds=true;},
  ]){
    const state=setup();
    state.afterRead=()=>change(state);
    assert.equal((await state.read()).error,"wwSheetChanged");
  }
});

test("automatic reading uses the approved service date and sermon, never stale client options or an unapproved sheet",async()=>{
  const state=setup();
  state.week.sermonInfo={title:"작은 순종으로 들어오는 빛",passage:"눅 1:26-38"};
  state.week.advertisementsConfirmed=false;
  assert.equal((await state.auto()).error,"wwCheckAds");
  assert.equal(state.reads.length,0);
  state.week.advertisementsConfirmed=true;
  const result=await state.auto();
  assert.match(result.text,/기쁨으로 주님께 순종합시다[\s\S]+\[성도 간 인사\]\n네, 감사합니다/);
  assert.match(result.text,/생일자들이 앞으로 나온 후/);
  assert.doesNotMatch(result.text,/지난 범위|이전인사/);
  assert.match(result.text,/목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다/);
  assert.equal(result.host.prayer,true);
  assert.equal(result.host.range,"");
  assert.equal(state.reads.length,1);
  assert.equal(state.checks,3);
  state.afterRead=()=>{state.week.advertisementsConfirmed=false;};
  assert.equal((await state.auto()).error,"wwSheetChanged");
});

test("pastoral prayer and reading range require explicit source lines and come only once",()=>{
  const list=[opening,closing("목사님 기도","[목사님 기도]"),closing("성경 통독 안내","이번 달 통독 범위: 창세기"),closing("순모임 안내","순별로 모여주세요.")];
  const draft=draftFromAnnouncements(list,host,"all","",true);
  assert.ok(draft.text.endsWith("[목사님 기도]"));
  assert.equal(draft.text.split("[목사님 기도]").length,2);
  assert.match(draft.text,/이번 달 성경 통독 범위는 창세기입니다/);
  assert.equal(scriptIssue(draft.host,draft.text,list),undefined);
  assert.equal(matchesAnnouncementRoster(draft.host,list),true);
  assert.equal(matchesAnnouncementRoster({...draft.host,range:"지난 범위"},list),false);
  const updated=draftFromAnnouncements([opening,closing("수요 기도회","함께 기도합시다.")],draft.host,"all",draft.text,true);
  assert.doesNotMatch(updated.text,/창세기|목사님 기도/);
});

test("ordinary Sunday reads the service notices once, with spoken details and no first-Sunday carryover",()=>{
  const service=[{phase:"start",title:"예배 환영",body:"환영합니다."},
    {phase:"start",title:"MT",body:"- 1월 8일 모입니다\n- 장소: 본당\n- 미리 RSVP를 부탁드립니다"},
    {phase:"start",title:"찬양으로 연결",body:"함께 일어나 찬양합니다."},
    closing("새가족 등록","명단: 김예시")];
  const draft=draftFromAnnouncements(service,hostFields("2026-12-13",{title:"새해",passage:"시 1편"}),"all","",true);
  assert.match(draft.text,/새해에도 주님과 함께 걸어가요!/);
  assert.match(draft.text,/먼저, 뉴웨이브 MT 안내입니다\.\n1월 8일 모입니다\.\n장소는 본당입니다\.\n미리 참석 여부 등록을 부탁드립니다\./);
  assert.doesNotMatch(draft.text,/찬양으로 연결|김예시|예배 후 광고|\n- /);
  assert.equal(scriptIssue(draft.host,draft.text,service),undefined);
  assert.equal(scriptIssue(draft.host,draft.text.replace("본당","교육관"),service),"mcFacts");
});
