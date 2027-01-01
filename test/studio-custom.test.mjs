import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const dir = "src/app/worship/announcements/";
const load = appModuleLoader();
const { prepareSlides, layout } = load(dir+"slide-design.ts");
const { initialFrame, freeRegions } = load(dir+"free-layout.ts");
const { miriLink } = load(dir+"miri-link.ts");
const { projectFile, readProject, changeSlide } = load(dir+"studio-project.ts");
const { workingFile, openWorkingFile } = load(dir+"slide-reconcile.ts");
const day = "2027-01-03";
const row = { phase:"start", category:"", url:"", title:"겨울 수련회", body:"1월 22일 저녁 7시에 만나요." };
const seed = prepareSlides([row], day)[0];
const frame = initialFrame(seed);
const ctx = { measureText(s) {return {width: s.length * 36};} };

test("free text uses the chosen font size, supports a single block and rejects collisions",()=>{
  const s = {...seed, frame};
  assert.equal(layout(ctx,s).parts.length,2);
  assert.ok(layout(ctx,s).parts[0].family.includes("98px"));
  assert.equal(layout(ctx,{...s,body:""}).parts.length,1);
  assert.equal(layout(ctx,{...s,title:""}).parts.length,1);
  assert.equal(layout(ctx,{...s,title:"",body:""}),null);
  assert.equal(layout(ctx,{...s,frame:{...frame,title:{...frame.title,y:frame.body.y}}}),null);
  assert.equal(layout(ctx,{...s,body:"내용 ".repeat(250)}),null);
  const {boxes,qr} = freeRegions({...s,url:"https://example.org/"});
  assert.ok(boxes.every(b=>b.x+b.width/2 < qr[0]));
});

test("only local working files retain validated design links, and reopening requires review",()=>{
  const miri = "https://www.miricanvas.com/v/demo";
  for (const value of ["https://miricanvas.com.evil.example","http://miricanvas.com/","javascript:alert(0)","https://bad@miricanvas.com"])
    assert.equal(miriLink(value),undefined);
  const edition = {original:[seed],drafts:[seed]};
  const slide = {...seed,frame,checked:true,miri};
  const saved = workingFile(day,1,edition,[slide],false);
  const next = openWorkingFile(saved,day,2,edition).slides[0];
  assert.equal(next.miri,miri);
  assert.equal(next.frame.title.size,98);
  assert.equal(next.checked,false);
  assert.equal(next.review,true);
  assert.equal(openWorkingFile(saved.replace(miri,"https://example.org"),day,1,edition).slides[0].miri,undefined);
  assert.equal(projectFile(day,1,[slide],false).includes(miri),false);
  assert.equal(changeSlide(slide,{body:"updated"},seed).checked,false);
  assert.equal(changeSlide(seed,{body:"updated"},seed).review,true);
});

test("projects reject external images and invalid typography and load legacy layouts",()=>{
  const open = patch=>readProject(projectFile(day,1,[{...seed,...patch}],false),day,1,[seed]);
  assert.equal(open({}).slides[0].body,row.body);
  assert.throws(()=>open({finished:"https://example.org/art.png"}));
  assert.throws(()=>open({finished:"data:image/png;base64,AAA"}));
  const moved = {...frame,title:{...frame.title,x:54.3,y:33.4}};
  assert.equal(open({frame:moved}).slides[0].frame.title.x,54.3);
  assert.equal(open({frame:moved}).slides[0].frame.title.y,33.4);
  for(const patch of [{size:221},{size:98.2},{x:-20},{x:"34"},{y:29.123},{color:"black"},{face:"__proto__"},{face:"unknown"}])
    assert.throws(()=>open({frame:{...frame,title:{...frame.title,...patch}}}));
});

test("AI uses one saved approved row only, enforces permission, quota, revision and facts",async()=>{
  const source = {approved:true,approvedAt:"2027-01-03",revision:2,rows:[row]};
  let canImport=true, rate=false, approval="ok", output=row.body, calls=0;
  const mock=appModuleLoader({globals:{process:{env:{BULLETIN_AI_ENABLED:"true",OPENAI_API_KEY:"test",BULLETIN_AI_MODEL:"test"}}},mocks:{
    "./slide-action":{readSlideSource:async()=>source,checkSlideApproval:async()=>approval},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async name=>
      name==="worship_week"?{data:{canImport,basis:{script:"mock"}}}:{error:rate?{message:"rate_limit"}:null}}})},
    "@/lib/bulletin-generation-server":{proposeSlideCopy:async input=>{
      calls++;
      assert.equal(input.body,row.body);
      assert.equal(input.lines,3);
      return {body:output,warnings:[]};
    }},
  }});
  const {suggestSlideCopy}=mock(dir+"slide-copy-action.ts");
  const run=()=>suggestSlideCopy(day,2,0,3);
  assert.equal((await suggestSlideCopy(day,2,0,5)).error,"denied");
  assert.equal((await suggestSlideCopy(day,1,0,3)).error,"changed");
  source.approved=false;
  assert.equal((await run()).error,"changed");
  source.approved=true;
  source.rows=[{...row,body:"명단 000-000-0000"}];
  assert.equal((await run()).error,"private");
  source.rows=[row];
  canImport=false;
  assert.equal((await run()).error,"denied");
  canImport=true;
  rate=true;
  assert.equal((await run()).error,"limit");
  rate=false;
  approval="changed";
  assert.equal((await run()).error,"changed");
  assert.equal(calls,0);
  approval="ok";
  assert.equal((await run()).body,row.body);
  output="1월 23일 저녁 7시에 만나요.";
  assert.equal((await run()).error,"facts");
  output=row.body+" 신청 마감";
  assert.equal((await run()).error,"facts");
});
