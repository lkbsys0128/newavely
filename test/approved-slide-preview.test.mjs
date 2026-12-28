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
