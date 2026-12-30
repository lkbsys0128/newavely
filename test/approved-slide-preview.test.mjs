import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function run(file, values) {
  const source = readFileSync("src/app/worship/announcements/" + file + ".ts", "utf8");
  const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const out = {};
  new Function("exports","require","process",js)(out,()=>values,values);
  return out;
}
test("Slide production requires a Preview project, verified member and editor or service team",async()=>{
  const values={
    cache: f=>f, getRequestAuth:async()=>({user:{app_metadata:{}}}),
    getRenderNavigation:async()=>({role:"member"}),myWorshipAccess:async()=>({teams:["service"]}),
    env:{VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://xghrctxjtjnnhnpqvzav.supabase.co"}
  };
  const access=run("slide-access",values).canUseSlidePreview;
  assert.equal(await access(),true);
  values.env.VERCEL_ENV="production";assert.equal(await access(),false);
  values.env.VERCEL_ENV="preview";values.env.ROLE_LAB_ENABLED="true";assert.equal(await access(),false);
  values.env.ROLE_LAB_ENABLED="false";
  values.myWorshipAccess=async()=>({teams:["music"],duties:[{task:"adSlides"}]});assert.equal(await access(),false);
  values.getRenderNavigation=async()=>({role:"owner"});assert.equal(await access(),true);
  values.getRequestAuth=async()=>({user:null});assert.equal(await access(),false);
});
test("browser ZIP uses ordered, uncompressed, UTF-8 filenames",async()=>{
  const {pngZip}=run("slide-files",{});
  const data=Uint8Array.of(1,2,3).buffer;
  const bytes=await pngZip([{name:"01_안내.png",data},{name:"02_환영.png",data}]).arrayBuffer();
  const v=new DataView(bytes);
  assert.equal(v.getUint32(0,true),0x04034b50);
  assert.equal(v.getUint16(6,true),0x800);
  assert.equal(v.getUint16(v.byteLength-12,true),2);
  assert.equal(v.getUint32(v.getUint32(v.byteLength-6,true),true),0x02014b50);
});

test("v2 uses a pinned per-environment endpoint, rejects cross-routing and supports an off switch",()=>{
  const ref="a".repeat(20), pv="xghrctxjtjnnhnpqvzav";
  const env={VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co"};
  const target=run("slide-access",{cache:f=>f,env}).slideTarget;
  assert.equal(target(),null);
  env.NW_SLIDES_MODE="production-v2";
  assert.equal(target(),null);
  env.NW_SLIDES_PRODUCTION_REF=ref;
  assert.deepEqual(target(),{lane:"production",fn:"nw-ads-v2",origin:env.NEXT_PUBLIC_SUPABASE_URL,transport:"http"});
  env.NEXT_PUBLIC_SUPABASE_URL="https://"+pv+".supabase.co";
  assert.equal(target(),null);
  env.NW_SLIDES_PRODUCTION_REF=pv;
  assert.equal(target(),null);
  env.VERCEL_ENV="preview";
  assert.equal(target(),null);
  env.NW_SLIDES_MODE="preview-v2";
  assert.equal(target().fn,"nw-ads-v2");
  env.NW_SLIDES_MODE="off";
  assert.equal(target(),null);
  delete env.NW_SLIDES_MODE;
  assert.equal(target().fn,"nw-ads-v1-archive-read");
});

test("queue transport is opt-in and preserves lane, project and role-lab isolation",()=>{
  const pv="xghrctxjtjnnhnpqvzav", prod="a".repeat(20);
  const origin=ref=>"https://"+ref+".supabase.co";
  const env={NW_SLIDES_PRODUCTION_REF:prod};
  const target=run("slide-access",{cache:f=>f,env}).slideTarget;
  for(const [lane,ref,otherLane,otherRef] of [
    ["production",prod,"preview",pv],["preview",pv,"production",prod]
  ]){
    Object.assign(env,{VERCEL_ENV:lane,NEXT_PUBLIC_SUPABASE_URL:origin(ref),
      NW_SLIDES_PRODUCTION_REF:prod,ROLE_LAB_ENABLED:"false",NW_SLIDES_MODE:lane+"-v2"});
    assert.deepEqual(target(),{lane,origin:origin(ref),transport:"http",fn:"nw-ads-v2"});
    env.NW_SLIDES_MODE=lane+"-v2-queue";
    assert.deepEqual(target(),{lane,origin:origin(ref),transport:"queue",fn:"nw-ads-v2"});
    env.NEXT_PUBLIC_SUPABASE_URL=origin(otherRef);
    assert.equal(target(),null);
    env.NEXT_PUBLIC_SUPABASE_URL=origin(ref);
    env.NW_SLIDES_MODE=otherLane+"-v2-queue";
    assert.equal(target(),null);
    env.NW_SLIDES_MODE=lane+"-v2-queue";
    env.ROLE_LAB_ENABLED="true";
    assert.equal(target(),null);
    env.ROLE_LAB_ENABLED="false";
    env.NW_SLIDES_MODE="off";
    assert.equal(target(),null);
    env.NW_SLIDES_MODE="unknown";
    assert.equal(target(),null);
  }
  Object.assign(env,{VERCEL_ENV:"production",NW_SLIDES_MODE:"production-v2-queue",
    NEXT_PUBLIC_SUPABASE_URL:origin(prod)});
  delete env.NW_SLIDES_PRODUCTION_REF;
  assert.equal(target(),null);
  Object.assign(env,{NW_SLIDES_PRODUCTION_REF:pv,NEXT_PUBLIC_SUPABASE_URL:origin(pv)});
  assert.equal(target(),null);
  Object.assign(env,{VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:origin(pv)});
  delete env.NW_SLIDES_MODE;
  assert.deepEqual(target(),{lane:"preview",origin:origin(pv),transport:"http",fn:"nw-ads-v1-archive-read"});
});

test("signed PNG download paths are bound to the exact project, lane, job and slot",async()=>{
  const pv="https://xghrctxjtjnnhnpqvzav.supabase.co",prod="https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
  const file={n:1,slot:3,job:"99999999-9999-4999-8999-999999999999",label:"환영"};
  const old="nw-miri-pv-1227-v3",sandbox="nw-slides-preview-v2",live="nw-slides-prod-v2";
  const code=ts.transpileModule(readFileSync("src/app/worship/announcements/slide-files.ts","utf8"),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  for(const [origin,bucket,archive,ok] of [[pv,old,true,true],[pv,old,false,false],[pv,sandbox,false,true],
    [pv,live,false,false],[prod,old,true,false],[prod,live,false,true],[prod,sandbox,false,false]]){
    let fetches=0;
    const mod={};
    new Function("exports","process","fetch",code)(mod,{env:{NEXT_PUBLIC_SUPABASE_URL:origin}},async()=>{fetches++;throw Error("stop at network boundary");});
    const url=origin+"/storage/v1/object/sign/"+bucket+"/"+file.job+"/03.png";
    await assert.rejects(mod.downloadSlides("2026-12-27",[file],[url],1,archive));
    assert.equal(fetches,Number(ok));
    await assert.rejects(mod.downloadSlides("2026-12-27",[file],[url.replace("03.png","02.png")],1,archive));
    assert.equal(fetches,Number(ok));
  }
});
