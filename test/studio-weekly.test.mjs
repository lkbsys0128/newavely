import test from "node:test";
import assert from "node:assert/strict";
import {appModuleLoader} from "./helpers/load-app-module.mjs";

const root="src/app/worship/announcements/";
const load=appModuleLoader();
const {studioPlan,brief}=load(root+"design-ideas.ts");
const {prepareSlides}=load(root+"slide-design.ts");
const day="2027-01-03";
const row={title:"새가족 등록",body:"비공개문구",category:"환영",phase:"start",url:"https://example.org/private"};
const rows=[{...row,phase:"end",title:"성경 완독자"},{...row,phase:"other"},row];

function setup(approved,variant="") {
  const log={claims:[],requests:[]};
  const source={day,revision:3,approved,approvedAt:approved?day:null,rows};
  const week={day,canImport:variant!=="denied",editor:true,materials:{managedAds:true},tasks:{},
    advertisementsConfirmed:approved,basis:{script:"basis"},sourceRevision:7};
  const mock=appModuleLoader({globals:{
    process:{env:{BULLETIN_AI_ENABLED:"true",OPENAI_API_KEY:"dummy",BULLETIN_AI_MODEL:"test"}},
    fetch:async(_url,init)=>{
      const payload=JSON.parse(init.body);
      log.requests.push(payload);
      const result={ad2:studioPlan("scripture"),ad1:studioPlan("desk")};
      if(variant==="missing")delete result.ad1;
      if(variant==="invalid")result.ad2.editorial=-1;
      if(variant==="late")source.revision++;
      return Response.json({status:"completed",output:[{type:"message",content:[
        {type:"output_text",text:JSON.stringify(result)}]}]});
    },
  },mocks:{
    "./slide-action":{readSlideSource:async()=>({...source})},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async(name,args)=>{
      if(name==="worship_week")return {data:week};
      log.claims.push({name,args});
      if(variant==="early")source.revision++;
      return {error:variant==="limit"?{message:"rate_limit"}:null};
    }}})},
  }});
  return {...log,run:mock(root+"weekly-design-action.ts").requestWeeklyDesign};
}

test("one claim and one metadata-only provider request for the entire draft or approved edition",async()=>{
  const slides=prepareSlides(rows,day);
  assert.equal(brief(slides[0],"auto").signUp,true);
  for(const approved of [true,false]){
    const {run,requests,claims}=setup(approved);
    const {plans,error}=await run(day,3,approved);
    assert.equal(error,undefined);
    assert.equal(claims.length,1);
    assert.equal(claims[0].name,approved?"claim_worship_edit":"claim_worship_draft_edit");
    if(!approved)assert.equal(claims[0].args.p_source,"draft:7:basis");
    assert.equal(requests.length,1);
    const request=requests[0];
    assert.equal(request.store,false);
    assert(!/비공개문구|등록|완독자|example|private/.test(request.input));
    assert.deepEqual(JSON.parse(request.input).map(r=>r.brief.theme),["desk","scripture"]);
    assert.deepEqual(request.text.format.schema.required,["ad1","ad2"]);
    assert.equal(plans.length,2);
    assert.equal(plans[0].scene,studioPlan("desk").scene);
    assert.equal(plans[1].scene,studioPlan("scripture").scene);
  }
});

test("reject stale, forbidden, limited or partial weekly generations without retries",async()=>{
  const {run,requests}=setup(false);
  assert.equal((await run(day,3,true)).error,"changed");
  assert.equal((await run(day,2,false)).error,"changed");
  assert.equal((await run(day,0,false)).error,"denied");
  assert.equal(requests.length,0);
  for(const [variant,error,calls] of [["early","changed",0],["late","changed",1],["limit","limit",0],
    ["denied","denied",0],["missing","offline",1],["invalid","offline",1]]){
    const item=setup(false,variant);
    assert.equal((await item.run(day,3,false)).error,error,variant);
    assert.equal(item.requests.length,calls);
  }
});
