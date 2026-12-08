import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const load = appModuleLoader();
const { AccountAccessError, classifyDataLoadError, dataLoadMessageKey } = load("src/lib/data-load-errors.ts");
const { formatSupabaseError } = load("src/lib/supabase/data.ts");
const { translate } = loadTsModule("../src/lib/i18n.ts");
const secret = "private@example.invalid SQL SELECT member_phone secret-token";

test("data errors expose only allowlisted messages, never raw error details",()=>{
  for(const error of [new Error(secret),secret,{message:secret,details:secret,hint:secret,code:"42P01"},
    {message:secret,code:"42501"}, {name:"TimeoutError",message:secret},null,undefined]) {
    const message=formatSupabaseError(error);
    assert.equal(typeof message,"string");assert.ok(message.length>0);assert.ok(!message.includes("private@"));
    assert.ok(!message.includes("SELECT"));assert.ok(!message.includes("secret-token"));
  }
  assert.equal(classifyDataLoadError({code:"42501"}),"forbidden");
  assert.equal(classifyDataLoadError({code:"57014"}),"timeout");
});

test("account restoration eligibility uses trusted error type rather than provider text",()=>{
  for(const code of ["account_deleted","account_inactive"]) {
    assert.equal(classifyDataLoadError(new AccountAccessError(code,secret)),code);
    assert.equal(classifyDataLoadError({name:"AccountAccessError",accessCode:code,message:"이전에 삭제된 멤버 계정"}),"unavailable");
  }
  assert.equal(classifyDataLoadError(new Error("현재 비활성화되어 로그인할 수 없습니다")),"unavailable");
});

test("every error state has Korean and English user guidance",()=>{
  for(const code of ["account_deleted","account_inactive","forbidden","timeout","unavailable"]) {
    const key=dataLoadMessageKey(code);
    assert.ok(translate("ko",key));assert.ok(translate("en",key));assert.notEqual(translate("ko",key),translate("en",key));
  }
});

test("failed page loader returns safe diagnostics and logs only a generated reference and category",async()=>{
  const logs=[]; const original=console.error; console.error=(...args)=>logs.push(args);
  try {
    const loaded=appModuleLoader({mocks:{
      "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{},user:{id:"private-user",email:secret}})},
      "@/lib/supabase/data":{getOrCreateCurrentMember:async()=>{throw {code:"42501",message:secret,details:secret};},formatSupabaseError},
    }})("src/lib/app-page-data.ts");
    const result=await loaded.getAppPageData();
    assert.equal(result.status,"error");assert.equal(result.errorCode,"forbidden");
    assert.match(result.reference,/^[a-f0-9-]{36}$/);
    assert.equal(logs[0][0],"app_page_load_failed");
    assert.deepEqual(Object.keys(logs[0][1]).sort(),["code","reference"]);
    assert.equal(logs[0][1].reference,result.reference);
    assert.ok(!JSON.stringify({result,logs}).includes(secret));
    assert.ok(!JSON.stringify({result,logs}).includes("private-user"));
  } finally {console.error=original;}
});
