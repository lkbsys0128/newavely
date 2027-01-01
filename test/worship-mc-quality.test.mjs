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

test("full social-copy fixture remains readable without AI, and outdated post-service wrappers fail quality checks",()=>{
  const full=[
    rows[0], rows[1], rows[2], rows[3],
    {phase:"end",title:"MT",body:"2027년의 시작, 새로운 순원들과 금방 친해질 수 있는 신년 MT가 찾아옵니다! ☃️✨\n\n어색함은 잠시 내려두고, 다양한 엑티비티를 통해 함께 웃으며 추억 쌓는 시간이에요~\n\n원활한 준비를 위해 RSVP 부탁드립니다!!\n\n📅 일시: 2027년 1월 8일(금) 6:30PM\n\n📍 장소: 형제교회 빌딩 2 (3700 Example Pkwy, Bothell, WA 98021)"},
    {phase:"end",title:"새로운 순배정",body:"오늘부터 2027년 새로운 순 시즌이 시작됩니다!\n\n스크린에 보이는 순 편성표에서 본인의 이름을 확인하시고 해당 순장님을 찾아가 주시면 되겠습니다.\n\n특별히 이번 순모임은 6개월 동안 진행되는데요. 길지 않은 시간인 만큼 서로에게 먼저 다가가고 주님 안에서 더욱 가까워지며 교제의 기쁨을 풍성히 누리시길 소망합니다!"},
  ];
  const plan=prepareScript(day,"full-fixture",null,full);
  const draft=assembleScript(plan,reviewScriptReply(plan,{greeting:"",items:[],warnings:[]}),full);
  assert.ok(draft);
  assert.equal(draft.issues.length,0);
  assert.equal(publicationIssue(draft.host,draft.text,full),undefined);
  const {end}=splitScript(draft.text);
  assert.match(end[3],/2027년을 맞아 .*신년 MT가 진행됩니다\./);
  assert.match(end[3],/액티비티.*추억을 쌓는/);
  assert.match(end[3],/참석 여부 등록을 부탁드립니다!/);
  assert.match(end[3],/2027년 1월 8일\(금\) 오후 6시 30분/);
  assert.match(end[3],/형제교회 빌딩 2 \(3700 Example Pkwy, Bothell, WA 98021\)/);
  assert.match(end[4],/2027년.*\n.*순장님.*\n.*6개월/);
  assert.doesNotMatch(draft.text,/RSVP|6:30PM|엑티비티|☃|📅|📍/);
  assert.doesNotMatch(JSON.stringify(plan.input),/김예시|오가명|박가명|한가명|이예시|순장님/);
  for (const old of [
    draft.text.replace(end[0]+"\n\n",""),
    draft.text.replace("광고는 이상 마치겠습니다.","이상으로 광고를 마치겠습니다."),
    draft.text.replace("목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다.","이제 목사님께서 기도해 주시겠습니다."),
  ]) {
    assert.ok(finalQualityIssues(old).length);
    assert.ok(publicationIssue(draft.host,old,full));
  }
});

test("realistic six-reader and three-graduate saved draft preserves names, cues, and order without AI disclosure",()=>{
  const readers="가예시, 나가명, 다가명, 라예시, 마가명, 바예시";
  const graduates="사예시, 아가명, 자예시";
  const source=[...rows.slice(0,2),{...rows[2],body:readers},{...rows[3],body:graduates},...rows.slice(4)];
  const plan=prepareScript(day,"draft:10:sample",null,source,false,true);
  // No name from a ceremonial row goes to the provider.
  assert.doesNotMatch(JSON.stringify(plan.input),/가예시|나가명|다가명|라예시|마가명|바예시|사예시|아가명|자예시/);
  const result=assembleScript(plan,reviewScriptReply(plan,{greeting:"",items:[],warnings:[]}),undefined);
  assert.ok(result);
  assert.equal(result.host.readers,readers);
  assert.equal(result.host.graduates,graduates);
  const end=splitScript(result.text).end;
  assert.match(end[1],/^1\. 12월 뉴웨이브 성경 완독자/);
  assert.ok(end[1].includes(readers+" 형제자매님들입니다."));
  assert.match(end[2],/^2\. 새가족 수료/);
  assert.ok(end[2].includes(graduates+" 형제자매님들입니다."));
  assert.match(end.at(-1),/목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다\./);
  assert.doesNotMatch(result.text,/확인 필요/);
  assert.equal(finalQualityIssues(result.text).length,0);
  const blocks=result.text.split("\n\n");
  assert.ok(result.issues.every(issue=>!/성경 완독자|새가족 수료/.test(blocks[issue.index] ?? "")));
  assert.equal(publicationIssue(result.host,result.text,source),"mcWaitReapproval");
  const invalid=source.map((r,i)=>i===2?{...r,body:"명단: 미정"}:r);
  const missing=draftFromAnnouncements(invalid,hostFields(day),"all","",false,true);
  assert.match(missing.text,/확인 필요: 광고 명단/);
  assert.ok(finalQualityIssues(missing.text).some(x=>x.reason==="mcRosterMissing"));
});

test("late greeting proposal rebases only the target line and rejects changed greetings or revisions",()=>{
  const {rebaseScriptGreeting}=load("src/lib/worship-greeting.ts");
  const fields={title:"사랑",passage:"요 13:34"};
  const week={day,sermonInfo:fields,basis:{script:"sample"},materials:{digest:"abc"},advertisementsConfirmed:true,tasks:{script:{revision:3}}};
  const draft=draftFromAnnouncements(rows,hostFields(day),"all","",true);
  const request={week,host:draft.host};
  const proposal=applyScriptGreeting(week,draft.text,draft.host,"서로 사랑하며 섬겨요!",true);
  assert.ok(proposal);
  const latest=draft.text.replace("예배에 앞서","  예배에 앞서").replace("신년 MT","수정한 MT")+"\n수동 마무리";
  const manualHost={...draft.host,manual:true,instructions:"유지할 메모"};
  const current={week,host:manualHost,text:latest};
  const result=rebaseScriptGreeting(proposal,request,current);
  assert.equal(result?.text,latest.replace(proposal.before,proposal.after));
  assert.equal(result?.host.manual,true);
  assert.equal(result?.host.instructions,manualHost.instructions);
  assert.equal(rebaseScriptGreeting(proposal,request,{...current,text:latest.replace(proposal.before,"수동 인사말")}),null);
  assert.equal(rebaseScriptGreeting(proposal,request,{...current,text:latest.replace(proposal.before,proposal.after)}),null);
  assert.equal(rebaseScriptGreeting(proposal,request,{...current,week:{...week,tasks:{script:{revision:4}}}}),null);
  assert.equal(rebaseScriptGreeting(proposal,request,{...current,week:{...week,basis:{script:"new"}}}),null);
  assert.equal(rebaseScriptGreeting(proposal,request,{...current,host:{...manualHost,source:"changed"}}),null);
});
