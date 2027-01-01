import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
const load=appModuleLoader();
const {prepareScript,reviewScriptReply,assembleScript,finalQualityIssues}=load("src/lib/worship-script-ai.ts");
const {draftFromAnnouncements,hostFields,splitScript,greeting,publicationIssue}=load("src/lib/worship-mc.ts");
const {applyScriptGreeting}=load("src/lib/worship-greeting.ts");
const day="2027-01-03";
const rows=[
  {phase:"start",title:"예배 환영",body:"환영합니다."},
  {phase:"start",title:"새가족 등록",body:"예배 후 웰컴팀을 찾아주세요."},
  {phase:"end",title:"12월 뉴웨이브 성경 완독자",body:"김예시, 오가명, 박가명"},
  {phase:"end",title:"새가족 수료",body:"한가명, 이예시"},
  {phase:"end",title:"MT",body:"신년 MT가 진행됩니다! ☃️\n원활한 준비를 위해 RSVP 부탁드립니다!!\n📅 일시: 2027년 1월 8일(금) 6:30PM\n📍 장소: 빌딩 2"},
  {phase:"end",title:"새로운 순배정",body:"스크린에서 이름을 확인하시고 해당 순장님을 찾아주세요."},
];
test("monthly unlabelled rosters, default greeting and spoken logistics stay in the correct phase",()=>{
  const plan=prepareScript(day,"sample",null,rows);
  const draft=assembleScript(plan,reviewScriptReply(plan,{greeting:"지어낸 주제",items:[],warnings:[]}),rows);
  assert.ok(draft);
  assert.equal(publicationIssue(draft.host,draft.text,rows),undefined);
  const {start,end}=splitScript(draft.text);
  assert.match(start.join("\n"),/양옆과 앞뒤[\s\S]*주님 안에서 함께 예배드리게 되어 반갑습니다/);
  assert.match(end[0],/파송 찬양 후[\s\S]*네, 광고 및 환영하는 시간이 있겠습니다/);
  assert.match(end[1],/^1\. 12월 뉴웨이브 성경 완독자\n먼저, 12월 성경 통독을 마치신 분들을 축하하겠습니다\.\n김예시, 오가명, 박가명 형제자매님들입니다\.\n말씀과 함께하신 분들께 격려의 박수/);
  assert.match(end[2],/^2\. 새가족 수료[\s\S]*한가명, 이예시 형제자매님들입니다[\s\S]*축하와 환영의 박수/);
  assert.match(end[3],/참석 여부 등록[\s\S]*1월 8일\(금\) 오후 6시 30분[\s\S]*빌딩 2/);
  assert.match(end.at(-1),/^광고는 이상 마치겠습니다\.\n목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다\.\n\[목사님 기도\]$/);
  assert.doesNotMatch(draft.text,/RSVP|6:30PM|☃|📅|📍|지어낸 주제|\[확인 필요/);
  assert.doesNotMatch(JSON.stringify(plan.input),/김예시|오가명|박가명|한가명|이예시/);
  const pending=draftFromAnnouncements(rows,hostFields(day),"all","",false);
  assert.doesNotMatch(pending.text,/김예시|한가명|이예시/);
  assert.match(pending.text,/확인 필요: 광고 명단/);
  assert.ok(finalQualityIssues(draft.text.replace("김예시, 오가명, 박가명 형제자매님들입니다.","김예시, 오가명, 박가명")).length);
  assert.ok(finalQualityIssues(draft.text.replace("2. 새가족 수료","5. 새가족 수료")).length);
  const fields={title:"사랑",passage:"요 13:34"};
  const week={day,sermonInfo:fields,basis:{script:"sample"},materials:{digest:"abc"},advertisementsConfirmed:true};
  const patched=applyScriptGreeting(week,draft.text,draft.host,"서로 사랑하며 섬겨요!",true);
  assert.equal(patched.text,draft.text.replace(greeting(draft.host),patched.after));
  assert.deepEqual([...splitScript(patched.text).end], [...end]);
});
