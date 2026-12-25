import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { appModuleLoader } from "../../test/helpers/load-app-module.mjs";

// Synthetic transport: model query shape and serialization, not DB or Vercel latency.
const baseline = process.argv[2] ?? "3ccb218f3d6d6b3860f0e8faf371246614eb543c";
assert.match(baseline, /^[a-f0-9]{40}$/);
const members = Array.from({length:300}, (_, i) => ({
  id: String(i), name:"Sample "+i, auth_user_id:"account"+i, group_id:"group",
  status:"active", role:"member", email:"example"+i+"@example.org", custom_fields:{english_name:"Sample"},
  phone:"example", address:"example", baptism_status:"example", care_notes:"example", groups:{name:"Group"},
}));
const groups = [{id:"group",name:"Group",leader_member_id:"0",leader:{name:"Sample 0"}}];
const read = file => {
  const path = relative(process.cwd(), file);
  if (!path.startsWith("src/")) return readFileSync(file,"utf8");
  return execFileSync("git",["show",baseline+":"+path],{encoding:"utf8"});
};
function fixture(before) {
  let calls = [];
  const client = { from(table) {
    const q = {
      select(fields) { q.fields = fields; return q; },
      eq(field,value) { if (field === "id") q.id = value; return q; },
      order(){return q;},limit(){return q;},maybeSingle(){q.single=true;return q;},
      then(resolve,reject) {
        let rows = table === "members" ? members : table === "groups" ? groups : [];
        if (q.id) rows = rows.filter(r => r.id === q.id);
        if (q.single) rows = {name:rows[0].name,english_name:"Sample"};
        if (table === "groups" && !q.fields.includes("leader")) rows = groups.map(({id,name})=>({id,name}));
        const json = JSON.stringify(rows);
        calls.push([table,Buffer.byteLength(json)]);
        return Promise.resolve({data:JSON.parse(json),error:null}).then(resolve,reject);
      }
    };
    return q;
  }};
  const loader = appModuleLoader({read:before ? read : undefined});
  const data = loader("src/lib/supabase/data.ts");
  const load = appModuleLoader({read:before ? read : undefined, mocks:{
    "@/lib/supabase/data":{...data,getOrCreateCurrentMember:async()=>({id:"0",role:"welcome",status:"active"})},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"account0"},supabase:client})},
    "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
  }})("src/lib/app-page-data.ts");
  return async page => {
    calls = [];
    const start = process.cpuUsage();
    const result = await load.getAppPageData({page});
    assert.equal(result.status,"ready");
    if (page !== "audit") assert.equal(result.user.name,"Sample 0 (Sample)");
    if (page === "new-family") assert.equal(result.groups[0].name,"Group");
    const bytes = Buffer.byteLength(JSON.stringify(result));
    const cpu = process.cpuUsage(start);
    return {reads:calls.length,dbBytes:calls.reduce((sum,c)=>sum+c[1],0),loaderBytes:bytes,us:cpu.user+cpu.system};
  };
}
const old = fixture(true), current = fixture(false);
for (const page of ["feedback","new-family","audit"]) {
  const results = [[],[]];
  for (let i=0;i<45;i++) for (const j of i%2 ? [0,1]:[1,0]) {
    const row = await [old,current][j](page);
    if (i >= 5) results[j].push(row);
  }
  console.log(page, results.map(rows=>{
    rows.sort((a,b)=>a.us-b.us);
    const {reads,dbBytes,loaderBytes}=rows[0];
    return {reads,dbBytes,loaderBytes,p50us:rows[19].us,p95us:rows[37].us};
  }));
}
