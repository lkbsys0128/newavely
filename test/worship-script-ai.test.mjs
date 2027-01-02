import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load=appModuleLoader();
const {prepareScript,reviewScriptReply,assembleScript}=load("src/lib/worship-script-ai.ts");
const {scriptIssue,scriptDraftIssue,publicationIssue,greeting,hostFields,sameFacts}=load("src/lib/worship-mc.ts");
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
  "1월 8-9일에는 빌딩2에서 뉴웨이브 MT가 열립니다.\n함께하실 분들 중 아직 참석 여부 등록을 하지 않으신 분은 신청해 주세요.",
  "다음 주일에 새로운 순 배정을 발표합니다.\n오늘은 지금의 순원들과 함께하는 마지막 순모임입니다.\n서로에게 고마웠던 일 한 가지씩 나눠 보시면 어떨까요?",
];
const plan=prepareScript(day,"v1",sermon,rows);
const reply={greeting:"우리도 예수님을 바라보며 새롭게 시작해요!",warnings:[],
  items:spoken.map((text,i)=>({id:String(i+2),text,warnings:[]}))};

test("builds one spoken draft in sheet order, reattaches private names locally and passes publication checks",()=>{
  assert.deepEqual([...plan.input.items.map(r=>r.mode)],["visit","welcome","notice","notice","notice"]);
  assert.doesNotMatch(JSON.stringify(plan.input),/박예시|최가명/);
  const draft=assembleScript(plan,reviewScriptReply(plan,{...reply,items:[...reply.items].reverse()}),rows);
  assert.equal(draft.issues.length,0);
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
  ]) assert.ok(reviewScriptReply(plan,invalid).issues.length);
  for(const [i,bad] of [[2,"9시"],[3,"빌딩2"],[3,"참석 여부 등록"],[4,"다음 주일"],[0,"뒤쪽"]]) {
    const changed=structuredClone(reply);
    changed.items[i].text=spoken[i].replace(bad,"다른");
    assert.ok(reviewScriptReply(plan,changed).issues.length,bad);
  }
  for(const text of ["- "+spoken[2],plan.input.items[2].body]){
    const changed=structuredClone(reply);
    changed.items[2].text=text;
    assert.ok(reviewScriptReply(plan,changed).issues.length);
  }
});

test("server action gates approval and quota, uses server data and drops a stale response without saving",async()=>{
  let sermonInfo=sermon;
  let managedReads=0, revision=0, approved=false, revoked=false, changed=false, blocked=false, during=()=>{},calls=0,claims=0,reads=0;
  const rpc=async name=>{
    if(name==="claim_worship_edit") {claims++;return blocked?{error:{message:"rate_limit"}}:{data:true};}
    assert.equal(name,"worship_week");
    return {data:{editor:!revoked,canImport:true,advertisementsConfirmed:approved,sermonInfo,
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
      calls++;assert.equal(JSON.stringify(input),JSON.stringify(prepareScript(day,"v1",sermonInfo,rows).input));during();return reply;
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
  approved=true; during=()=>{};
  for (const absent of [null,{title:"",passage:""},{title:sermon.title,passage:" "},{title:"확인 필요",passage:sermon.passage}]) {
    sermonInfo=absent;
    const before=calls;
    const draft=await regenerate();
    assert.ok(draft.text.includes(greeting(draft.host)));
    assert.ok(draft.text.includes(spoken[0]));
    assert.equal(draft.host.greeting,"");
    assert.equal(calls,before+1);
    assert.equal(publicationIssue(draft.host,draft.text,rows),undefined);
  }
  during=()=>{sermonInfo=sermon;};
  assert.equal((await regenerate()).error,"wwChanged");
});

test("equivalent spoken ranges pass both generation and publication, while different schedules fail",()=>{
  for (const date of ["1월 8일부터 9일까지","1월 8~9일","1월 8일 – 1월 9일","01월 08일~09일"]) {
    const candidate=structuredClone(reply);
    candidate.items[3].text=spoken[3].replace("1월 8-9일에는",date+" ");
    const draft=assembleScript(plan,reviewScriptReply(plan,candidate),rows);
    assert.equal(draft.issues.length,0);
    assert.ok(draft.text.includes(date));
    assert.equal(scriptIssue(draft.host,draft.text,rows),undefined);
  }
  for (const invalid of ["1월 8~10일","1월 8일부터 2월 9일까지","1월 8일과 1월 9일","1월 9~8일","1월 8일"]) {
    assert.equal(sameFacts("1월 8-9일",invalid),false,invalid);
  }
  assert.ok(sameFacts("일시: 1월 8-9일 오후 7:30","일시: 1월 8일부터 9일까지 오후 7시 30분"));
  assert.ok(sameFacts("오후 7시 반","오후 7:30"));
  for (const invalid of ["오전 7시 30분","오후 7:31","오후 7시","오후 7시 30분 2층"]) {
    assert.equal(sameFacts("오후 7시 30분",invalid),false);
  }
  assert.equal(sameFacts("회비 8-9원","회비 8~9원"),false);
  assert.equal(sameFacts("https://example.com/1월8-9일","https://example.com/1월8~9일"),false);
});

test("the second pass can only repair rejected blocks and keeps local names out of the response",()=>{
  const bad=structuredClone(reply);
  bad.items[1].text+=" 박예시님입니다.";
  bad.items[3].text=spoken[3].replace("빌딩2","빌딩9");
  const first=reviewScriptReply(plan,bad);
  assert.deepEqual(Array.from(first.issues,i=>i.index),[3,5]);
  const second=reviewScriptReply(plan,{...reply,greeting:"다른 인사!",items:[reply.items[1],
    {...reply.items[2],text:spoken[2]+" 다른 문장입니다."},bad.items[3]]},first);
  const draft=assembleScript(plan,second,rows);
  assert.deepEqual(structuredClone(draft.issues),[{index:5,reason:"mcSourceMismatch"}]);
  assert.equal(draft.host.greeting,reply.greeting);
  assert.equal(scriptIssue(draft.host,draft.text,rows),undefined);
  assert.ok(draft.text.includes(spoken[1]));
  assert.doesNotMatch(draft.text,/빌딩9|다른 문장|박예시님/);
  assert.ok(draft.text.includes(plan.base.text.split("\n\n")[5]));
  assert.equal(draft.text.split("박예시").length,2);
});

test("a single limited retry only sends failed source rows, never previous output, and rechecks rights",async()=>{
  for (const scenario of ["ok","invalid","limit","failure","revoked","changed","greeting"]) {
    let calls=0,claims=0,reads=0,history=0;
    const rpc=(name,args)=>{
      if(name==="worship_week" && args.p_day!==day) {
        history++;
        return {abortSignal:async()=>({data:{day:args.p_day,tasks:{script:{published:"1. 캠프\n참여해 주세요."}}}})};
      }
      if (name==="claim_worship_edit") {
        claims++;
        return claims===2 && scenario==="limit"?{error:{message:"rate_limit"}}:{data:true};
      }
      assert.equal(name,"worship_week");
      return {data:{editor:!(scenario==="revoked" && calls===2),canImport:true,advertisementsConfirmed:true,
        sermonInfo:sermon,basis:{script:"v1"},materials:{digest:"current",managedAds:true},tasks:{}}};
    };
    const loadAction=appModuleLoader({mocks:{
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"editor"},supabase:{rpc}})},
      "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
      "./worship-music":{},"@/lib/worship-music":{},"@/lib/bulletin-worship-sync-server":{},
      "@/lib/worship-sources":{withLinks:w=>w,effectiveAnnouncements:async()=>{
        reads++;return {digest:scenario==="changed" && calls===2?"other":"current",rows};
      }},
      "@/lib/bulletin-generation-server":{generateWorshipScript:async(input,mode)=>{
        calls++;
        assert.match(input.style,/해요체/);
        if (calls===1) {
          const bad=structuredClone(reply);
          if (scenario==="greeting") bad.greeting="";
          else bad.items[3].text="개인정보 555-0111";
          return bad;
        }
        assert.equal(mode,scenario==="greeting"?"greeting":"items");
        assert.equal(JSON.stringify(input.items),JSON.stringify(scenario==="greeting"?[]:[plan.input.items[3]]));
        if (scenario==="failure") throw new Error("timeout");
        return {...reply,items:scenario==="invalid" || scenario==="greeting"?[]:[reply.items[3]]};
      }},
    }});
    const {hostDraft}=loadAction("src/app/worship/actions.ts");
    const res=await hostDraft(day,"current",{...hostFields(day),source:"v1"},"all","",{kind:"script",revision:0});
    assert.equal(claims,2);
    assert.equal(history,12);
    assert.equal(calls,scenario==="limit"?1:2);
    assert.equal(reads,calls+1);
    if (scenario==="revoked" || scenario==="changed") {
      assert.equal(res.error,scenario==="revoked"?"wwChanged":"wwSheetChanged");
      continue;
    }
    const fallback=["invalid","limit","failure"].includes(scenario);
    assert.equal(res.issues.length,fallback?1:0);
    assert.equal(res.text.includes(spoken[3]),!fallback);
    assert.ok(res.text.includes(spoken[2]));
    assert.doesNotMatch(res.text,/555-0111/);
    assert.equal(scriptIssue(res.host,res.text,rows),undefined);
  }
});

test("directional parking changes never pass review and unsafe replies are never shown",()=>{
  const notices=[notice("주차 안내","이번 주일은 북쪽 주차장을 이용해 주세요.")];
  const sample=prepareScript(day,"v1",sermon,notices);
  const candidate={...reply,items:[{id:sample.input.items[0].id,text:"이번 주일에는 남쪽 주차장에 주차해 주세요.",warnings:[]}]};
  const checked=reviewScriptReply(sample,candidate);
  assert.equal(checked.issues[0].reason,"mcSourceMismatch");
  const draft=assembleScript(sample,checked,notices);
  assert.match(draft.text,/북쪽/);
  assert.doesNotMatch(draft.text,/남쪽/);
});

test("an unverified greeting uses the local invitation, without dropping other approved text",()=>{
  const checked=reviewScriptReply(plan,{...reply,greeting:"‘시작되는 새로운 삶’의 은혜를 함께 나눠요"});
  assert.equal(checked.issues.length,1);
  assert.equal(checked.issues[0].index,1);
  const draft=assembleScript(plan,checked,rows);
  assert.equal(draft.text.split("\n\n")[1],plan.base.text.split("\n\n")[1]);
  assert.equal(scriptIssue(draft.host,draft.text,rows),undefined);
  for (const line of spoken) assert.ok(draft.text.includes(line));
});

test("only explicit overwrite saves an unverified draft, retaining published content and assignment",async()=>{
  const generated=structuredClone(reply);
  generated.items[3].text=spoken[3].replace("1월 8-9일","1월 8일부터 9일까지").replace("참석 여부 등록","참가 등록");
  const stored={revision:2,script:"기존 초안",published:"기존 공개본",state:"done",assignee:"사회자",note:"인계 메모"};
  const week={day,editor:true,canImport:true,advertisementsConfirmed:true,sermonInfo:sermon,
    basis:{script:"v1"},materials:{digest:"current",managedAds:true},tasks:{script:stored}};
  let conflict=false,claims=0,moved=false;
  const writes=[];
  const rpc=async (name,args)=>{
    if (name==="claim_worship_edit") {claims++;return {data:true};}
    assert.equal(name,"worship_week");
    if (!args.p_step) return {data:week};
    writes.push(args);
    if (conflict) return {error:{message:"changed"}};
    return {data:{...week,tasks:{script:{...stored,revision:3,state:args.p_state,script:args.p_script,host:args.p_host}}}};
  };
  const loadAction=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"editor"},supabase:{rpc}})},
    "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
    "./worship-music":{},"@/lib/worship-music":{},"@/lib/bulletin-worship-sync-server":{},
    "@/lib/worship-sources":{withLinks:w=>w,effectiveAnnouncements:async()=>({digest:"current",rows})},
    "@/lib/bulletin-generation-server":{generateWorshipScript:async()=>{
      if (moved) week.tasks.script={...stored,revision:3};
      return generated;
    }},
  }});
  const {hostDraft}=loadAction("src/app/worship/actions.ts");
  const run=(item,automatic=false)=>hostDraft(day,"old",{...hostFields(day),source:"old"},"all","",{kind:"script",...item},automatic);
  const direct={revision:2,overwrite:true};
  assert.equal((await run({overwrite:true})).error,"wwError");
  assert.equal((await run(direct,true)).error,"wwError");
  assert.equal((await run({...direct,revision:1})).error,"wwConflict");
  week.advertisementsConfirmed=false;
  assert.equal((await run(direct)).error,"wwCheckAds");
  week.advertisementsConfirmed=true;
  assert.equal(claims,0);
  const preview=await run({revision:2});
  assert.equal(preview.issues.length,1);
  assert.equal(writes.length,0);
  const before=claims;
  const saved=await run(direct);
  assert.equal(claims,before+1);
  assert.equal(saved.overwritten,true);
  assert.equal(saved.week.tasks.script.published,stored.published);
  assert.equal(saved.week.tasks.script.revision,3);
  assert.equal(writes.length,1);
  const [write]=writes;
  assert.equal(write.p_state,"review");
  assert.equal(write.p_step,"script");
  assert.equal(write.p_revision,2);
  assert.equal(write.p_assignee,stored.assignee);
  assert.equal(write.p_note,stored.note);
  assert.equal(write.p_review,undefined);
  assert.match(write.p_script,/참가 등록/);
  assert.equal(write.p_host.source,"v1");
  conflict=true;
  assert.equal((await run(direct)).error,"wwConflict");
  moved=true;
  assert.equal((await run(direct)).error,"wwChanged");
  assert.equal(writes.length,2);
});

test("direct draft mode still protects roster names, and publishing still checks times",()=>{
  const candidate=structuredClone(reply);
  candidate.items[1].text+=" 박예시님입니다.";
  candidate.items[2].text=spoken[2].replace("9시","10시");
  const review=reviewScriptReply(plan,candidate,undefined,true);
  const draft=assembleScript(plan,review,undefined);
  assert.equal(draft.issues.length,1);
  assert.equal(draft.issues[0].index,3);
  assert.doesNotMatch(draft.text,/박예시님/);
  assert.match(draft.text,/10시/);
  assert.equal(scriptIssue(draft.host,draft.text,rows),"mcFacts");
});

test("publication accepts spoken honorifics only for the same ordered opening roster",()=>{
  const {text,host}=assembleScript(plan,reviewScriptReply(plan,reply),rows);
  const line="박예시, 최가명 형제자매님들입니다.";
  assert.ok(text.includes(line));
  for (const spoken of ["박예시, 최가명님입니다.","박예시님, 최가명님입니다.","박예시·최가명 님들입니다!"]) {
    assert.equal(scriptIssue(host,text.replace(line,spoken),rows),undefined,spoken);
  }
  for (const spoken of ["최가명, 박예시님입니다.","박예시, 김다른님입니다.","최가명님입니다.",
    "박예시, 최가명, 김추가님입니다.",line+"\n김추가님입니다.",""]) {
    let position;
    const issue=scriptIssue(host,text.replace(line,spoken),rows,p=>{position=p;});
    assert.ok(issue,spoken);
    if (spoken) assert.deepEqual(structuredClone(position),{phase:"start",number:2});
  }
  let position;
  assert.equal(scriptIssue(host,text.replace(line,"박예시, 최가명님입니다.").replace("9시","8시"),rows,
    p=>{position=p;}),"mcFacts");
  assert.equal(position.number,3);
});

test("a legacy skipped welcome requires explicit host review even when its text stays unchanged",async()=>{
  const {text,host}=assembleScript(plan,reviewScriptReply(plan,reply),rows);
  const script=text.replace(/2\. 새가족 환영\n[\s\S]*?(?=\n\n)/,"2. 새가족 환영\n스킵");
  const {publicationIssue}=load("src/lib/worship-mc.ts");
  const {saveAndPublishScript}=load("src/app/worship/script-publication.ts");
  let position;
  assert.equal(publicationIssue(host,script,rows,at=>{position=at;}),"mcNames");
  assert.deepEqual(structuredClone(position),{phase:"start",number:2});
  const update={key:"script",state:"done",revision:7,host:{...host,manual:true},script,reviewed:true,basis:"v1"};
  const steps=[];
  const result=await saveAndPublishScript(update,async value=>{
    steps.push([value.state,value.revision,value.reviewed]);
    assert.equal(value.script,script);
    assert.equal(value.host.manual,true);
    if(value.reviewed) assert.equal(publicationIssue(value.host,value.script,rows),undefined);
    return {week:{basis:{script:"v1"},tasks:{script:{...value,revision:value.revision+1}}}};
  },week=>assert.equal(week.tasks.script.state,"review"));
  assert.deepEqual(steps,[["review",7,false],["done",8,true]]);
  assert.equal(result.week.tasks.script.state,"done");
});

test("publish the exact saved revision only after the approved roster and sheet pass review",async()=>{
  const {text,host}=assembleScript(plan,reviewScriptReply(plan,reply),rows);
  const script=text.replace("박예시, 최가명 형제자매님들입니다.","박예시, 최가명님입니다.");
  const digest="a".repeat(64);
  const task={state:"review",revision:3,host,script,assignee:"",note:""};
  const week={day,editor:true,canImport:true,advertisementsConfirmed:true,
    basis:{script:"v1"},materials:{digest,managedAds:true},tasks:{script:task}};
  const writes=[];
  const rpc=async(name,args)=>{
    assert.equal(name,"worship_week");
    if (!args.p_step) return {data:week};
    writes.push(args);
    return {data:{...week,tasks:{script:{...task,state:args.p_state,published:args.p_script}}}};
  };
  const loadAction=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"editor"},supabase:{rpc}})},
    "@/lib/supabase/service-role":{createServiceRoleClient:()=>({rpc:async(name,args)=>{
      assert.equal(name,"review_worship_script");
      writes.push(args);
      return {data:"reviewed"};
    }})},
    "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
    "./worship-music":{},"@/lib/worship-music":{},"@/lib/bulletin-worship-sync-server":{},
    "@/lib/worship-sources":{withLinks:w=>w,effectiveAnnouncements:async()=>({digest,rows})},
    "@/lib/bulletin-generation-server":{},
  }});
  const {worshipAction}=loadAction("src/app/worship/actions.ts");
  const publish=(extra={})=>worshipAction({day,update:{...task,key:"script",state:"done",reviewed:true,basis:"v1",digest,...extra}});
  assert.equal((await publish({revision:2})).error,"wwConflict");
  assert.equal((await publish({host:{...host,manual:true}})).error,"wwConflict");
  assert.equal((await publish({digest:"b".repeat(64)})).error,"wwSheetChanged");
  task.script=script.replace("박예시, 최가명님입니다.","박예시님입니다.");
  assert.deepEqual(structuredClone(await publish()),{error:"mcNames",position:{phase:"start",number:2}});
  assert.equal(writes.length,0);
  task.script=script;
  const result=await publish();
  assert.equal(result.week?.tasks.script.published,script,result.error);
  assert.equal(writes.length,2);
  assert.equal(writes[0].p_revision,3);
  assert.equal(writes[1].p_review,"reviewed");
  // A reviewed manual draft can differ from the snapshot without changing it.
  task.host={...host,manual:true};
  for(const names of ["김다른, 박예시님입니다.","최가명님입니다.","스킵"]) {
    task.script=script.replace("박예시, 최가명님입니다.",names);
    const edited=await publish();
    assert.equal(edited.week?.tasks.script.published,task.script,edited.error);
  }
  week.advertisementsConfirmed=false;
  assert.equal((await publish()).error,"wwCheckAds");
  week.advertisementsConfirmed=true;
  week.canImport=false;
  assert.equal((await publish()).error,"wwCheckAds");
});

test("missing sermon uses a complete default greeting, never accepts guessed model greeting, and preserves validation",()=>{
  for (const missing of [undefined,null,{title:"",passage:""},{title:sermon.title,passage:""},{title:"",passage:sermon.passage},{title:"미정",passage:sermon.passage}]) {
    const draftPlan=prepareScript(day,"v1",missing,rows);
    assert.equal(draftPlan.input.title,"");
    assert.equal(draftPlan.input.passage,"");
    assert.equal(draftPlan.sermonReady,false);
    for (const modelGreeting of ["",reply.greeting]) {
      const review=reviewScriptReply(draftPlan,{...reply,greeting:modelGreeting});
      assert.equal(review.issues.length,0);
      const draft=assembleScript(draftPlan,review,rows);
      assert.ok(draft);
      assert.equal(draft.host.greeting,"");
      assert.ok(draft.text.includes(greeting(draft.host)));
      assert.ok(draft.text.includes("[성도 간 인사]"));
      assert.ok(draft.text.includes(spoken[2]));
      assert.ok(!draft.text.includes(reply.greeting));
      assert.equal(scriptDraftIssue(draft.host,draft.text,rows),undefined);
      assert.equal(publicationIssue(draft.host,draft.text,rows),undefined);
      assert.ok(scriptDraftIssue(draft.host,draft.text.replace("9시","10시"),rows));
      assert.ok(scriptDraftIssue(draft.host,draft.text.replace("9시","TBD"),rows));
      assert.ok(scriptDraftIssue(draft.host,draft.text.replace(greeting(draft.host),"임의의 인사"),rows));
    }
  }
});
