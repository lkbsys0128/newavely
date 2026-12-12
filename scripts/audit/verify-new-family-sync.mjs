import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { createPrayerModuleLoader } from "../../test/helpers/load-prayer-module.mjs";

assert.ok(process.argv.includes("--confirm-local"),"Requires --confirm-local; synthetic local containers only");
const context="desktop-linux",name=`newavely-sync-${process.pid}`,pg=`${name}-db`,api=`${name}-api`;
const docker=(args,input)=>execFileSync("docker",["--context",context,...args],{encoding:"utf8",input,stdio:["pipe","pipe","pipe"],timeout:30000});
assert.ok(docker(["context","inspect",context,"--format","{{.Endpoints.docker.Host}}"] ).trim().startsWith("unix://"));
for(const image of ["postgres:17.6","postgrest/postgrest:v13.0.7"]) docker(["image","inspect",image]);
const sql=text=>docker(["exec","-i",pg,"psql","-X","-U","postgres","-v","ON_ERROR_STOP=1","-At"],text).trim();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function ready(check) { for(let i=0;i<60;i++){try{if(await check())return;}catch{}await pause(500);}throw new Error("Local service startup timed out"); }
const secret=randomBytes(40).toString("hex");
const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const body=`${encode({alg:"HS256",typ:"JWT"})}.${encode({role:"service_role",exp:Math.floor(Date.now()/1000)+600})}`;
const token=`${body}.${createHmac("sha256",secret).update(body).digest("base64url")}`;
const created=[];
try {
  docker(["network","create",name]); created.push("network");
  docker(["run","--detach","--pull=never","--name",pg,"--network",name,"--network-alias","db","--memory","512m","--cpus","1","--tmpfs","/var/lib/postgresql/data","-e","POSTGRES_HOST_AUTH_METHOD=trust","postgres:17.6"]);created.push(pg);
  await ready(()=>docker(["exec",pg,"pg_isready","-U","postgres"]).includes("accepting connections"));
  sql(`create role anon;create role service_role bypassrls;create role authenticator login noinherit;
    grant anon,service_role to authenticator;create table members(id uuid primary key);
    create function current_member_role() returns text language sql as $$select null::text$$;`);
  sql(readFileSync(new URL("../../db/027_new_family_applicants.sql",import.meta.url),"utf8"));
  sql("grant select,insert,update on new_family_applicants to service_role;");
  docker(["run","--detach","--pull=never","--name",api,"--network",name,"--memory","256m","--cpus","1","--publish","127.0.0.1::3000",
    "-e","PGRST_DB_URI=postgres://authenticator@db:5432/postgres","-e","PGRST_DB_SCHEMAS=public","-e","PGRST_DB_ANON_ROLE=anon","-e",`PGRST_JWT_SECRET=${secret}`,"postgrest/postgrest:v13.0.7"]);created.push(api);
  const address=docker(["port",api,"3000/tcp"]).trim();assert.match(address,/^127\.0\.0\.1:\d+$/);
  const base=`http://${address}`;await ready(async()=>(await fetch(base,{signal:AbortSignal.timeout(1000)})).ok);
  const responses=[];
  const client=createClient(base,token,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(url,options)=>{
    const target=new URL(String(url));assert.equal(target.origin,base);target.pathname=target.pathname.replace(/^\/rest\/v1/,"");
    const response=await fetch(target,{...options,signal:AbortSignal.timeout(10000)});
    responses.push({status:response.status,body:await response.clone().text()});return response;
  }}});
  let values=[["이름","메모"],["Synthetic Applicant","Initial"]];
  const sync=createPrayerModuleLoader({mocks:{"@/lib/google-sheets":{readGoogleSheetValues:async()=>({values,spreadsheetId:"synthetic",sheetName:"Responses",spreadsheetUrl:"https://example.invalid",scannedSheetNames:["Responses"]})}}})("src/lib/new-family-sync.ts").syncNewFamilyApplicantsFromSheet;
  assert.equal((await sync(client)).syncedRows,1);
  sql("update new_family_applicants set status='completed',expected_group='Managed group',converted_at='2026-12-06T00:00:00Z'");
  values=[["이름","메모"],["Synthetic Applicant","Updated"]];
  assert.equal((await sync(client)).syncedRows,1);
  assert.equal(sql("select count(*) from new_family_applicants"),"1");
  assert.equal(sql("select status||'|'||expected_group||'|'||memo from new_family_applicants"),"completed|Managed group|Updated");
  assert.equal(sql("select count(*) from new_family_applicants where converted_at is not null"),"1");
  assert.ok(responses.every(response=>response.body===""));
  console.log(JSON.stringify({environment:"Disposable local PostgreSQL 17.6 + PostgREST 13.0.7",requests:responses.length,responseBodiesEmpty:true,repeatedRows:1,managedFieldsPreserved:true}));
} finally {
  for(const item of created.reverse()) docker(item==="network"?["network","rm",name]:["rm","--force",item]);
}
