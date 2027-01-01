import test from "node:test";
import assert from "node:assert/strict";
import {appModuleLoader} from "./helpers/load-app-module.mjs";

const root="src/app/worship/announcements/";
const load=appModuleLoader();
const {themes,prepareSlides}=load(root+"slide-design.ts");
const {studioPlan,brief,accepts,designSet,moods}=load(root+"design-ideas.ts");
const {readProof,exampleProof}=load(root+"idea-proof.ts");
const {readProject,projectFile}=load(root+"studio-project.ts");
const row={title:"겨울 수련회",body:"내부용 테스트명 · 1월 22일 저녁 7시에 만나요.",url:"https://example.org/private",phase:"start",category:""};
const day="2027-01-03";
const slide=prepareSlides([row],day)[0];

test("all directions offer three editable designs and preserve copy, QR and review state",()=>{
  for(const theme of Object.keys(themes))for(const mood of moods){
    const seed={...slide,theme,checked:true,photo:"local"};
    const plan=studioPlan(theme,mood);
    assert(accepts(brief(seed,mood),plan));
    const designs=designSet(seed,theme,plan);
    assert.equal(new Set(designs.map(x=>x.artId??x.frame.cover.scene)).size,3);
    const restored=readProject(projectFile(day,2,designs,false),day,2,[seed,seed,seed]);
    for(const candidate of [...designs,...restored.slides]){
      assert.equal(candidate.title,slide.title);
      assert.equal(candidate.body,slide.body);
      assert.equal(candidate.url,slide.url);
      assert(!candidate.photo&&!candidate.checked&&candidate.review);
    }
  }
});

test("preview accepts local copy and allowlisted visuals only",()=>{
  assert.equal(exampleProof().rows.flatMap(r=>r.designs).length,21);
  const plan=studioPlan(slide.theme);
  const open=(patch)=>readProof(JSON.stringify({format:"newave-ideas-1",day,items:[{...slide,photo:"private",plan:{...plan,...patch}}]}));
  const result=open({});
  assert(result.rows[0].designs.every(x=>!x.url&&!x.photo));
  for(const patch of [{scene:"../icon"},{graphic:149},{graphic:plan.editorial},{palette:"__proto__"},{pick:"x"},{overlap:66},{size:1}])
    assert.throws(()=>open(patch));
});

test("AI receives only approved abstract signals and fails closed on quota, access, changes and invalid proposals",async()=>{
  let allowed=true, limited=false, calls=0, changed=false, invalid=false;
  const source={rows:[row],approved:true,revision:2,approvedAt:day};
  const config={BULLETIN_AI_ENABLED:"true",OPENAI_API_KEY:"dummy",BULLETIN_AI_MODEL:"fake"};
  const mock=appModuleLoader({globals:{process:{env:config}},mocks:{
    "./slide-action":{readSlideSource:async()=>source,checkSlideApproval:async()=>changed&&calls?"changed":"ok"},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async name=>
      name==="worship_week"?{data:{canImport:allowed,basis:{script:"mock"}}}:{error:limited?{message:"rate_limit"}:null}}})},
    "@/lib/bulletin-generation-server":{proposeStudioDesign:async input=>{
      calls++;
      assert(!/수련회|테스트명|22일|example|private|내부용/.test(JSON.stringify(input)));
      assert.equal(input.theme,"trip");
      return invalid?{...studioPlan("trip"),scene:"../private"}:studioPlan("trip");
    }},
  }});
  const {requestDesign}=mock(root+"design-action.ts");
  const run=()=>requestDesign(day,2,0,"auto");
  assert.equal((await requestDesign(day,2,0,"raw prompt")).error,"denied");
  assert.equal((await requestDesign(day,1,0,"auto")).error,"changed");
  assert.equal((await requestDesign(day,2,7,"auto")).error,"changed");
  source.approved=false;assert.equal((await run()).error,"changed");source.approved=true;
  allowed=false;assert.equal((await run()).error,"denied");allowed=true;
  limited=true;assert.equal((await run()).error,"limit");limited=false;
  assert.equal(calls,0);
  assert.equal((await run()).plan.scene,"lake");
  invalid=true;assert.equal((await run()).error,"offline");invalid=false;
  calls=0;changed=true;assert.equal((await run()).error,"changed");assert.equal(calls,1);
});

test("design cues distinguish schedules and invitations from greetings",()=>{
  const cues=(title,body)=>brief({...slide,title,body},"auto");
  for(const text of ["온라인으로 시청하시는 여러분","오신 분은 표시 장소에 모여 주시기 바랍니다","두 시간 동안"]) {
    assert.equal(cues("환영",text).hasTime,false);
  }
  for(const text of ["오후 6시반","저녁7시와 9시","오전 열한 시","9:30","6PM","6 p.m.","자정"]) {
    assert.equal(cues("모임",text).hasTime,true);
  }
  assert.equal(cues("새가족 환영","지난주에 등록해주신 분을 환영해요").signUp,false);
  assert.equal(cues("새가족 등록 안내","예배 후 웰컴팀으로 오세요").signUp,true);
  assert.equal(cues("모임","참가 신청을 부탁드립니다").signUp,true);
});

test("the real request schema limits artwork to this brief without transmitting source text",async()=>{
  let provider;
  const mock=appModuleLoader({globals:{
    process:{env:{BULLETIN_AI_ENABLED:"true",OPENAI_API_KEY:"dummy",BULLETIN_AI_MODEL:"test"}},
    fetch:async(_url,init)=>{
      const payload=JSON.parse(init.body);
      provider=payload;
      return Response.json({status:"completed",output:[{type:"message",content:[
        {type:"output_text",text:JSON.stringify(studioPlan("trip"))},
      ]}]});
    },
  }});
  const {proposeStudioDesign}=mock("src/lib/bulletin-generation-server.ts");
  const input=brief(slide,"quiet");
  await proposeStudioDesign(input);
  const schema=provider.text.format.schema;
  assert.equal(provider.store,false);
  assert.equal(schema.additionalProperties,false);
  assert.deepEqual(schema.properties.scene.enum,[...input.sceneOptions]);
  for(const key of ["graphic","editorial"]) {
    assert.deepEqual(schema.properties[key].enum,Array.from(input[key+"Options"],a=>a.id));
  }
  assert(!/수련회|테스트명|22일|example|private|내부용/.test(provider.input));
});

const {weeklyDesign}=load(root+"weekly-design.ts");
test("weekly picks spread concentrated model choices and leave source plans and copy intact",()=>{
  const rows=exampleProof().rows.map(({seed,plan})=>({
    seed:{...seed,url:"https://example.org/test"},
    plan:{...plan,pick:"A",palette:"cobalt",font:"poster",editorial:132,
      graphic:seed.theme==="trip"?150:seed.theme==="group"?112:115,
      scene:seed.theme==="desk"?"city":plan.scene},
  }));
  const raw=JSON.stringify(rows);
  const result=weeklyDesign(rows);
  assert.equal(JSON.stringify(rows),raw);
  assert.equal(JSON.stringify(weeklyDesign(rows)),JSON.stringify(result));
  assert.equal(new Set(result.map(r=>r.plan.pick)).size,3);
  assert.equal(new Set(result.flatMap(r=>r.designs.map(s=>s.artId??s.frame.cover.scene))).size,21);
  for(const [i,{seed,plan,designs}] of result.entries()){
    assert(accepts(brief(seed,"auto"),plan));
    assert.notEqual(plan.pick,result[i-1]?.plan.pick);
    assert.equal(seed,rows[i].seed);
    for(const s of designs)for(const k of ["title","body","url","phase"])assert.equal(s[k],seed[k]);
  }
  assert.equal(result.at(-1).plan.pick,"C");
});

test("old red-disc suggestions migrate safely and repeated themes stay within the brief",()=>{
  const old={...slide,plan:{...studioPlan(slide.theme),editorial:139}};
  const parsed=readProof(JSON.stringify({format:"newave-ideas-1",day,items:[old]}));
  assert.notEqual(parsed.rows[0].plan.editorial,139);
  assert.equal(weeklyDesign([]).length,0);
  const repeats=weeklyDesign(Array(50).fill(parsed.rows[0]));
  assert.equal(repeats.length,50);
  for(const r of repeats)assert(accepts(brief(r.seed,"auto"),r.plan));
});

test("schedule, venue and short names stay together through wrapping",()=>{
  const {wrap}=load(root+"slide-design.ts");
  for(const fact of ["빌딩 2","Room 19","오후 6시 30분","12월 31일","7:30 PM","가나다"]){
    const lines=wrap("시작 "+fact,fact.length+2,s=>s.length,2);
    assert.equal(lines[1],fact);
    assert.equal(wrap(fact,fact.length-1,s=>s.length,5),null);
  }
  assert.equal(wrap("빌딩\n2",10,s=>s.length,2).join("\n"),"빌딩\n2");
});
