import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const sheet = values => ({ values, spreadsheetId:"synthetic-sheet", sheetName:"Responses", spreadsheetUrl:"https://example.invalid/sheet", scannedSheetNames:["Responses"] });
const source = [["이름","이메일","예정 순","메모"],["Synthetic Applicant","fixture@example.invalid","Group A","Sheet memo"],["","","",""]];
function loader(readSheet) {
  return createPrayerModuleLoader({env:{NEW_FAMILY_SHEET_ID:"synthetic-sheet"},mocks:{"@/lib/google-sheets":{readGoogleSheetValues:readSheet}}})("src/lib/new-family-sync.ts");
}

test("repeated sheet sync uses stable keys and never overwrites app-managed status or conversion",async()=>{
  const stored=new Map(); const writes=[];
  const app=loader(async()=>sheet(source));
  const client={from:table=>{
    assert.equal(table,"new_family_applicants");
    return {upsert:async(rows,options)=>{
      writes.push({rows,options});
      for(const row of rows) stored.set(row.source_key,{...stored.get(row.source_key),...row});
      return {count:rows.length,error:null};
    }};
  }};
  const first=await app.syncNewFamilyApplicantsFromSheet(client);
  assert.equal(first.syncedRows,1); assert.equal(first.skippedRows,1);
  const key="synthetic-sheet:Responses:2";
  Object.assign(stored.get(key),{status:"completed",expected_group:"Operator group",converted_member_id:"synthetic-member",converted_at:"2026-12-06"});
  await app.syncNewFamilyApplicantsFromSheet(client);
  assert.equal(stored.size,1); assert.equal(stored.get(key).status,"completed");
  assert.equal(stored.get(key).expected_group,"Operator group"); assert.equal(stored.get(key).converted_member_id,"synthetic-member");
  for(const {rows,options} of writes) {
    assert.equal(options.onConflict,"source_key"); assert.equal(options.count,"exact");
    for(const field of ["status","expected_group","converted_member_id","converted_at"]) assert.equal(Object.hasOwn(rows[0],field),false);
  }
});

test("empty sheets do not delete existing rows and sheet/database failures are not success",async()=>{
  for(const values of [[],[source[0]],[source[0],["","","",""]]]) {
    const app=loader(async()=>sheet(values));
    const result=await app.syncNewFamilyApplicantsFromSheet({from:()=>{throw new Error("must not write");}});
    assert.equal(result.syncedRows,0);
  }
  const sheetFailure=loader(async()=>{throw new Error("synthetic sheet unavailable");});
  await assert.rejects(sheetFailure.syncNewFamilyApplicantsFromSheet({from:()=>{throw new Error("must not write");}}),/sheet unavailable/);
  const dbFailure=loader(async()=>sheet(source));
  await assert.rejects(dbFailure.syncNewFamilyApplicantsFromSheet({from:()=>({upsert:async()=>({error:{message:"synthetic database unavailable"},count:null})})}),/database unavailable/);
});

test("real Supabase client requests only a count, not applicant identifiers",async()=>{
  const requests=[];
  const supabase=createClient("https://synthetic.invalid","synthetic-key",{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(url,options)=>{
    requests.push({url:new URL(String(url)),headers:new Headers(options.headers),body:JSON.parse(options.body)});
    return new Response(null,{status:201,headers:{"content-range":"*/1"}});
  }}});
  const result=await loader(async()=>sheet(source)).syncNewFamilyApplicantsFromSheet(supabase);
  assert.equal(result.syncedRows,1); assert.equal(requests.length,1);
  assert.equal(requests[0].url.searchParams.get("on_conflict"),"source_key");
  assert.equal(requests[0].url.searchParams.has("select"),false);
  assert.match(requests[0].headers.get("prefer"),/count=exact/);
  assert.doesNotMatch(requests[0].headers.get("prefer"),/return=representation/);
});

function cron({secret="synthetic-secret",syncError=false,auditError=false,auditThrows=false}={}) {
  const calls=[];
  const route=createPrayerModuleLoader({env:{CRON_SECRET:secret},mocks:{
    "next/server":{NextResponse:Response},
    "@/lib/supabase/admin":{createAdminClient:()=>{calls.push("client");return {from:table=>{
      assert.equal(table,"audit_logs");return {insert:async()=>{calls.push("audit");if(auditThrows)throw new Error("secret@example.invalid");return {error:auditError?{message:"secret@example.invalid"}:null};}};
    }};}},
    "@/lib/new-family-sync":{syncNewFamilyApplicantsFromSheet:async()=>{calls.push("sync");if(syncError)throw new Error("secret@example.invalid");return {syncedRows:2,spreadsheetId:"synthetic-sheet",sheetName:"Responses"};}},
  }})("src/app/api/cron/sync-new-family/route.ts");
  return {calls,invoke:(authorization="Bearer synthetic-secret")=>route.GET(new Request("https://example.invalid/api/cron/sync-new-family",{headers:{authorization}}))};
}

test("new-family cron checks authorization before constructing a privileged client",async()=>{
  for(const secret of ["",undefined]) {
    const app=cron({secret:secret??""});assert.equal((await app.invoke()).status,401);assert.deepEqual(app.calls,[]);
  }
  const app=cron(); assert.equal((await app.invoke("Bearer wrong")).status,401); assert.deepEqual(app.calls,[]);
});

test("new-family cron cannot report success when audit storage failed after sync",async()=>{
  for(const options of [{auditError:true},{auditThrows:true}]) {
    const app=cron(options);const response=await app.invoke();const body=await response.json();
    assert.equal(response.status,503);assert.deepEqual(body,{ok:false,error:"audit_write_failed",dataSynced:true});
    assert.deepEqual(app.calls,["client","sync","audit"]);assert.ok(!JSON.stringify(body).includes("secret@"));
  }
});

test("sync failure skips audit, while complete success is reported only after audit",async()=>{
  const failed=cron({syncError:true});const response=await failed.invoke();
  assert.equal(response.status,503);assert.deepEqual(await response.json(),{ok:false,error:"sync_failed",dataSynced:false});
  assert.deepEqual(failed.calls,["client","sync"]);
  const success=cron();const result=await success.invoke();assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
  assert.deepEqual(success.calls,["client","sync","audit"]);
});
