import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { attendanceFixture, attendanceRenderer, roles } from "../../test/helpers/attendance-render-fixture.mjs";

const baseline = process.env.BASELINE_COMMIT || "739af91790e0c0d02320ce9cab75a4c614cda36d";
assert.match(baseline,/^[a-f0-9]{7,40}$/);
const beforeSource = execFileSync("git",["show",`${baseline}:src/components/dashboard.tsx`],{encoding:"utf8"});
const afterSource = readFileSync("src/components/dashboard.tsx","utf8");
const rows = [];
let equivalenceCases = 0;
for (const locale of ["ko","en"]) for (const query of ["","eventId=e0-0&groupId=g0"]) {
  const before = attendanceRenderer(beforeSource,{locale,query});
  const after = attendanceRenderer(afterSource,{locale,query});
  for (const role of roles) for (const global of [false,true]) for (const selected of [false,true]) {
    const props=attendanceFixture({role,global,selected});
    assert.equal(after(props),before(props),`Markup changed: ${role}, global=${global}, selected=${selected}, ${locale}, ${query}`);
    equivalenceCases++;
  }
  const empty=attendanceFixture({size:0,weeks:0,global:false,selected:false});
  assert.equal(after(empty),before(empty));
  equivalenceCases++;
}
const percentile = (samples, q) => [...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*q)-1];
for (const size of [50,300]) for (const global of [false,true]) {
  const props=attendanceFixture({size,weeks:52,global});
  const before=attendanceRenderer(beforeSource);
  const after=attendanceRenderer(afterSource);
  assert.equal(after(props),before(props));
  let beforeCalls=0, beforeRecords=0, afterCalls=0;
  attendanceRenderer(beforeSource,{onIndex:members=>{beforeCalls++; beforeRecords+=members.reduce((n,m)=>n+m.attendanceHistory.length,0);}})(props);
  attendanceRenderer(afterSource,{onIndex:()=>{afterCalls++;}})(props);
  assert.equal(beforeCalls,1); assert.equal(afterCalls,0);
  for(let i=0;i<10;i++){before(props);after(props);}
  const timings={before:[],after:[]};
  for(let i=0;i<40;i++) for(const [name,render] of i%2 ? [["after",after],["before",before]] : [["before",before],["after",after]]) {
    const start=performance.now(); render(props); timings[name].push(performance.now()-start);
  }
  rows.push({members:size,events:props.attendanceEvents.length,records:size*104,globalStats:global,
    warmups:10,samplesPerVersion:40,beforeIndexCalls:beforeCalls,afterIndexCalls:afterCalls,removedIndexRecordVisits:beforeRecords,
    beforeP50Ms:percentile(timings.before,.5),afterP50Ms:percentile(timings.after,.5),
    beforeP95Ms:percentile(timings.before,.95),afterP95Ms:percentile(timings.after,.95)});
}
const report={baseline,head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),workingTreeSource:true,
  beforeSourceSha256:createHash("sha256").update(beforeSource).digest("hex"),afterSourceSha256:createHash("sha256").update(afterSource).digest("hex"),
  node:process.version,react:JSON.parse(readFileSync("node_modules/react/package.json","utf8")).version,
  environment:"Local synthetic React server rendering; no network, DB, Auth or server actions. Not browser INP, hosted latency or real community data.",
  equivalenceCases,rows};
mkdirSync("output/attendance-render",{recursive:true});
writeFileSync("output/attendance-render/report.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
