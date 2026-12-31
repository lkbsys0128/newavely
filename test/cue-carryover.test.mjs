import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const {worshipCues, worshipCueFocus} = load("src/lib/worship-cue.ts");
const {previousViewSettings, carryOptions, carryIntoDraft} = load("src/lib/cue-carryover.ts");
const prior = "2026-12-27", day = "2027-01-03";
const data = (date, edits = {}) => ({
  day:date, current:day, host:date === day ? "New host" : "Previous host",
  canAds:true, cueSettings:{version:1, editable:date === day, edits},
});
const old = data(prior, {
  time:"15:00", rows:{cuePrayer:{note:"Private cue note"}},
  guides:{cueGuideMusic:"Old guidance",cueGuidePrayer:"Prayer guide"},
  views:{
    "role:music":{marks:{cueWelcome:"primary",cueVideo:"preparation",cueAfter:"primary"}},
    "lead:cueWelcome":{guide:"Host guide",marks:{cuePrayer:"none"}},
  },
});
const target = data(day);
const cues = worshipCues(target);
const previous = previousViewSettings(old,target);

test("carry only previous guidance and matching slots, keeping this week's manual overrides", () => {
  const current = {guides:{cueGuideMusic:"My draft"},views:{"role:music":{marks:{cueWelcome:"none"}}}};
  const options = carryOptions(cues,[],current,previous);
  const music = options.find(o=>o.key==="role:music");
  assert.equal(music.guide,undefined);
  assert.deepEqual({...music.marks},{cueVideo:"preparation"});
  const next = carryIntoDraft(current,[music]);
  assert.deepEqual({...next.guides},{cueGuideMusic:"My draft"});
  assert.deepEqual({...next.views["role:music"].marks},{cueWelcome:"none",cueVideo:"preparation"});
  assert.equal(next.views["lead:cueWelcome"],undefined);
  assert.equal(current.views["role:music"].marks.cueVideo,undefined);
  assert.ok(!carryOptions(cues,[],next,previous).some(o=>o.key==="role:music"));
  assert.equal(carryOptions(cues,[],{},{}).length,0);
});

test("bulk import follows the same duty instead of a previous name and includes only visible matching IDs", () => {
  const options = carryOptions(cues,["New host"],{},previous);
  assert.equal(options.length,3);
  assert.equal(options.find(o=>o.key==="lead:cueWelcome").value,"mine");
  const all = carryIntoDraft({},options);
  const mine = worshipCueFocus(cues,"mine",["New host"],all.views);
  assert.equal(mine.guideText,"Host guide");
  assert.equal(all.guides.cueGuideMusic,"Old guidance");
  assert.equal(all.guides.cueGuidePrayer,"Prayer guide");
  assert.equal(all.views["role:music"].marks.cueAfter,undefined);
  assert.equal(carryOptions(cues,[],all,previous).length,0);
  const id = "custom-75d13618-a241-4628-9e7f-5470e87d368c";
  const song = {id, title:"Test", seconds:40};
  const edits = {layout:[song,"cueVideo"],views:{"role:prayer":{marks:{[id]:"none",cueVideo:"primary",cuePrayer:"none"}}}};
  const match = previousViewSettings(data(prior,edits),data(day,{layout:["cueVideo",song]}));
  assert.deepEqual({...match.views["role:prayer"].marks},{[id]:"none",cueVideo:"primary"});
  const missing = previousViewSettings(data(prior,edits),data(day,{layout:[{...song,id:id.replace("75d","85d")}]}));
  assert.deepEqual({...missing.views},{});
});

function reader(target, source, calls, user={}) {
  return appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user,supabase:{rpc:async(name,{p_day})=>{
      calls.push([name,p_day]);
      return calls.length===1?target:source;
    }}})},
  }})("src/app/worship/cue/actions.ts").readPreviousCueViews;
}

test("load uses the signed-in editor, the exact preceding Sunday and two read-only RPCs",async()=>{
  const calls=[];
  const result=await reader({data:target},{data:old},calls)(day);
  assert.deepEqual(calls,[["read_worship_cue",day],["read_worship_cue",prior]]);
  assert.deepEqual(Object.keys(result).sort(),["guides","views"]);
  assert.equal(result.guides.cueGuideMusic,"Old guidance");
  assert.doesNotMatch(JSON.stringify(result),/Previous host|Private cue note|15:00/);
});

test("closed weeks, non-editors, incorrect dates and failed reads never produce importable changes",async()=>{
  const calls=[];
  assert.equal(await reader({}, {}, calls, null)(day),"denied");
  assert.equal(await reader({}, {}, calls)("2027-01-04"),"denied");
  assert.equal(calls.length,0);
  const blocked = data(day);
  blocked.cueSettings.editable=false;
  assert.equal(await reader({data:blocked},{data:old},calls)(day),"denied");
  assert.equal(calls.length,1);
  assert.equal(await reader({error:{message:"week_locked"}},{},[])(day),"denied");
  assert.equal(await reader({data:target},{error:{code:"42501"}},[])(day),"denied");
  assert.equal(await reader({data:target},{data:target},[])(day),"failed");
});
