import { execFileSync } from "node:child_process";
import { relative } from "node:path";
import assert from "node:assert/strict";
import { appModuleLoader } from "../test/helpers/load-app-module.mjs";

// Synthetic fixtures only. Never connects to Supabase or reads environment secrets.
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice(11);
const current = appModuleLoader()("src/lib/app-page-data.ts").buildGlobalAppStats;
const previous = baseline ? appModuleLoader({ read: file => execFileSync("git", ["show", `${baseline}:${relative(process.cwd(), file)}`], { encoding: "utf8" }) })("src/lib/app-page-data.ts").buildGlobalAppStats : null;
for (const [count, weeks] of [[200,52],[500,52],[500,156]]) {
  const groups = Array.from({length:20},(_,i)=>({id:`g${i}`,name:`Group ${i}`,leaderMemberId:null}));
  const events = Array.from({length:weeks},(_,i)=>{
    const day=new Date("2026-11-29T12:00:00Z"); day.setUTCDate(day.getUTCDate()-i*7);
    return ["주일 예배","순모임"].map((title,j)=>({id:`e${i}-${j}`,eventDate:day.toISOString().slice(0,10),title}));
  }).flat();
  const members=Array.from({length:count},(_,i)=>({id:`m${i}`,name:`Member ${i}`,displayName:`Member ${i}`,email:"",role:"member",status:"active",groupId:`g${i%20}`,groupName:`Group ${i%20}`,customFields:{},careFollowups:[],present:true,
    attendanceHistory:events.map((e,j)=>({eventId:e.id,status:(i+j)%4?"present":"absent",eventDate:e.eventDate,title:e.title}))}));
  const measure=(fn,page="all")=>{
    const run=()=>fn(members,groups,events,events[0].id,undefined,[],page);
    const result=run(); const times=[];
    for(let i=0;i<5;i++){const start=performance.now();run();times.push(performance.now()-start);}
    times.sort((a,b)=>a-b);
    return {result,ms:Number(times[2].toFixed(1))};
  };
  const after=measure(current);
  const before=previous?measure(previous):null;
  if(before) assert.deepEqual(JSON.parse(JSON.stringify(after.result)),JSON.parse(JSON.stringify(before.result)));
  console.log(JSON.stringify({members:count,events:events.length,records:count*events.length,
    baselineMs:before?.ms,optimizedAllMs:after.ms,attendanceMs:measure(current,"attendance").ms,
    profileMs:measure(current,"profile").ms,identical:before?true:undefined}));
}
