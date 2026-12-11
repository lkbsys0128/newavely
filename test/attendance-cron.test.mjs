import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/app/api/cron/ensure-sunday-attendance/route.ts",import.meta.url),"utf8");
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({ secret="fixture-only", fail=false }={}) {
  const calls=[]; const exports={};
  const data = { getLosAngelesMostRecentSunday:()=>"2026-12-06", ensureAttendanceEvent:async(client,options)=>{
    calls.push({client,options}); if(fail) throw new Error("synthetic failure");
  } };
  vm.runInNewContext(code,{exports,module:{exports},Request,Response,URL,Date,process:{env:{CRON_SECRET:secret}},
    require:name=>name.endsWith("/data") ? data : {createServiceRoleClient:()=>{calls.push("client");return "synthetic-client";}}});
  const invoke=(query="",authorization="Bearer fixture-only")=>exports.GET(new Request(`https://local.invalid/api/cron/ensure-sunday-attendance${query}`,{headers:{authorization}}));
  return {invoke,calls};
}

test("attendance cron rejects missing configuration and invalid authentication before privileged access", async()=>{
  const missing=fixture({secret:""}); assert.equal((await missing.invoke()).status,500); assert.deepEqual(missing.calls,[]);
  for(const auth of ["","Bearer wrong","fixture-only","bearer fixture-only"]) {
    const f=fixture(); assert.equal((await f.invoke("",auth)).status,401); assert.deepEqual(f.calls,[]);
  }
});
test("attendance cron rejects impossible calendar dates before creating a client", async()=>{
  for(const date of ["2026-02-29","2026-02-31","2026-04-31","2026-13-01","2026-00-01","2026-12-32","12/06/2026","2026-1-1"]) {
    const f=fixture(); assert.equal((await f.invoke(`?date=${date}`)).status,400,date); assert.deepEqual(f.calls,[]);
  }
});
test("attendance cron awaits one atomic provision call and preserves explicit date overrides", async()=>{
  for(const date of [null,"2028-02-29","2026-12-07"]) {
    const f=fixture(); const response=await f.invoke(date?`?date=${date}`:"");
    assert.equal(response.status,200);
    assert.equal((await response.json()).ensuredDate,date||"2026-12-06");
    assert.equal(f.calls.length,2);
    assert.equal(f.calls[1].options.targetDate,date||"2026-12-06");
    assert.equal(f.calls[1].options.autoCreateSundayWorship,true);
  }
  const failed=fixture({fail:true}); await assert.rejects(failed.invoke(),/synthetic failure/);
  assert.equal(failed.calls.length,2);
});
