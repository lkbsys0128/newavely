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
