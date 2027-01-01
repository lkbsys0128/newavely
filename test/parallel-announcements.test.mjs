import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day = "2027-01-03";
const week = { day, editor:true, canImport:true, sourceRevision:5, basis:{script:"base"},
  materials:{managedAds:true,sheetError:true}, tasks:{}, sermonInfo:{title:"감사",passage:"시 100편"} };
const row = {phase:"start",category:"",title:"겨울 모임",body:"오늘 오후 3시 본당",url:""};
const pending = {day,revision:2,approved:false,rows:[row,
  {...row,phase:"end",title:"1월 생일 축하",body:"명단: 김예시"},
  {...row,phase:"other",title:"기타 안내",body:"주보에만 표시"}]};

function setup({initial=week,latest=week,data=pending,user={id:"u"}}={}) {
  const calls=[];
  const supabase={rpc:async(name,args)=>{
    assert.equal(args.p_day,day);
    calls.push(name);
    if(name==="worship_week") return {data:calls.length===1?initial:latest};
    if(name==="read_weekly_announcements") return {data};
    throw Error(name);
  }};
  const load=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user,supabase})},
    "@/lib/sermons":{upcomingSunday:()=>day},
    "@/lib/prayer-meetings":{seattleDate:()=>day},
    "@/lib/worship-sources":{announcements:async()=>{calls.push("sheet");throw Error("unexpected sheet read");}},
  }});
  const {preparePendingScript}=load("src/app/worship/prepare-script.ts");
  const {scriptSource}=load("src/lib/worship-materials.ts");
  const {publicationIssue}=load("src/lib/worship-mc.ts");
  return {calls,publicationIssue,run:()=>preparePendingScript(day,scriptSource(week),"")};
}

test("private basic script preserves the saved roster while publication remains blocked",async()=>{
  const {calls,run,publicationIssue}=setup();
  const result=await run();
  assert.deepEqual(calls,["worship_week","read_weekly_announcements","worship_week"]);
  assert.equal(result.host.source,"draft:5:base");
  assert.match(result.text,/겨울 모임/);
  assert.match(result.text,/김예시 형제자매님들입니다/);
  assert.match(result.text,/목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다/);
  assert.doesNotMatch(result.text,/확인 필요: 광고 명단|주보에만/);
  assert.equal(publicationIssue(result.host,result.text),"mcWaitReapproval");
  assert.equal(publicationIssue({...result.host,manual:true},result.text),"mcWaitReapproval");
});

test("draft script fails closed on missing access, new edits, approval or inaccessible rows",async()=>{
  for(const changes of [{user:null},{initial:{...week,editor:false}},{initial:{...week,sourceRevision:6}},
    {latest:{...week,sourceRevision:6}},{latest:{...week,tasks:{script:{revision:1}}}},
    {latest:{...week,advertisementsConfirmed:true}},{data:null},{data:{...pending,approved:true}}]){
    const {calls,run}=setup(changes);
    assert.ok((await run()).error);
    assert.ok(!calls.includes("sheet"));
    if("user" in changes||changes.initial) assert.ok(!calls.includes("read_weekly_announcements"));
  }
  assert.equal((await setup({data:{...pending,rows:pending.rows.slice(1)}}).run()).error,"wwNoOpening");
});

const load=appModuleLoader();
const {updateSlides,workingFile,openWorkingFile}=load("src/app/worship/announcements/slide-reconcile.ts");
const slide=(title,body="원문")=>({title,body,phase:"start",url:"",theme:"trip",composition:"arch",review:false,checked:false});
const edition=(...slides)=>({original:slides,drafts:slides});
const a=slide("수련회"),b=slide("산책"),c=slide("모임");
const custom={...a,body:"내가 쓴 안내",photo:"data:image/jpeg;base64,YQ==",checked:true};
const updated={...a,body:"시간 변경",url:"https://example.com/"};

test("reconcile only affected slides, keep human design and wording, refresh live links and order",()=>{
  const old=edition(a,b,slide("삭제"));
  const next=edition(b,updated,c);
  const result=updateSlides(old,[custom,{...b,checked:true},slide("삭제")],next);
  assert.deepEqual([...result.affected],[1,2]);
  assert.deepEqual([...result.conflicts],[1]);
  assert.equal(result.unmatched,1);
  assert.equal(result.slides[0].checked,true);
  assert.equal(result.slides[1].checked,false);
  assert.equal(result.slides[1].body,custom.body);
  assert.equal(result.slides[1].photo,custom.photo);
  assert.equal(result.slides[1].url,updated.url);
  assert.deepEqual(result.slides[2],c);
  assert.equal(updateSlides(edition(a),[a],edition(updated)).slides[0].body,updated.body);
});

test("duplicate titles, renamed and phase-moved rows never inherit a private photo by position",()=>{
  for(const next of [edition(a,a),edition(b),edition({...a,phase:"end"})]){
    const result=updateSlides(edition(a),[custom],next);
    assert.equal(result.unmatched,1);
    assert.ok(result.slides.every(s=>!s.photo && s.body!==custom.body));
  }
  assert.equal(updateSlides(edition(a,a),[custom,a],edition(a)).unmatched,2);
});

test("reopening draft files against later revisions always uses live links, day and review state",()=>{
  const raw=workingFile(day,1,edition(a,b),[custom,b],true);
  const input=JSON.parse(raw);
  Object.assign(input.slides[0],{url:"https://invalid.example",checked:true});
  const result=openWorkingFile(JSON.stringify(input),day,3,edition(c,updated));
  assert.equal(result.slides[1].url,updated.url);
  assert.equal(result.slides[1].body,custom.body);
  assert.equal(result.slides[1].checked,false);
  assert.equal(result.unmatched,1);
  assert.equal(result.large,true);
  assert.throws(()=>openWorkingFile(raw,"2027-01-10",3,edition(a,b)));
  assert.throws(()=>openWorkingFile(raw,day,0,edition(a,b)));
  assert.throws(()=>openWorkingFile(raw,day,1,edition(b,a)));
  assert.throws(()=>openWorkingFile(raw,day,2,edition(c)));
  input.slides[0].photo="https://invalid.example";
  assert.throws(()=>openWorkingFile(JSON.stringify(input),day,2,edition(a)));
});

test("approval and reordering carry unchecked conflicts forward until review",()=>{
  const old=edition(a,b),next=edition(updated,b);
  const change=updateSlides(old,[custom,b],next);
  const moved=updateSlides(next,change.slides,edition(b,updated),change);
  assert.deepEqual([...moved.conflicts],[1]);
  assert.deepEqual([...moved.affected],[1]);
  moved.slides[1].checked=true;
  assert.equal(updateSlides(edition(b,updated),moved.slides,next,moved).conflicts.length,0);
});

test("a local working copy can restore unfinished drafts without accepting approval",()=>{
  for(const body of ["","가".repeat(10000)]){
    const file=workingFile(day,1,edition(a),[{...a,body,checked:true}],false);
    const opened=openWorkingFile(file,day,1,edition(a));
    assert.equal(opened.slides[0].body,body);
    assert.equal(opened.slides[0].checked,false);
  }
});
