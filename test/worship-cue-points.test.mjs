import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { worshipCues, worshipCueFocus } = load("src/lib/worship-cue.ts");
const { cueRunPoints } = load("src/lib/worship-cue-points.ts");
const week = { day:"2027-01-03", current:"2027-01-03", time:"14:00", canAds:true, host:"Example" };
const all = (cues, role="") => [...cueRunPoints(cues, worshipCueFocus(cues,role,["Example"])).values()].flat();

test("six team cues follow the real schedule, cues and mic without adding timed rows", () => {
  const cues = worshipCues({ ...week, cueSettings:{ edits:{ time:"15:30", rows:{cueWelcome:{mic:"W-25"}} } } });
  const before = JSON.stringify(cues);
  const points = cueRunPoints(cues,null);
  assert.deepEqual([...points.keys()],["cuePrepare","cueVideo","cueAnnouncements","cueSending","cueAfter"]);
  assert.equal(all(cues).length,6);
  assert.equal(points.get("cuePrepare")[1].time,"15:29");
  assert.equal(points.get("cuePrepare")[0].mic,"W-25");
  assert.equal(points.get("cueVideo")[0].mic,"W-25");
  assert.equal(JSON.stringify(cues),before);
});

test("closing instructions require a closing slot and never replace a removed cue", () => {
  const standard = { ...week, day:"2027-01-10", canAds:false, shared:true };
  assert.equal(all(worshipCues(standard)).length,4);
  assert.equal(all(worshipCues({...standard,hasClosing:true})).length,6);
  const layout = ["cueAnnouncements","cueVideo","cueAfter"];
  const points = all(worshipCues({...week, cueSettings:{edits:{layout}}}));
  assert.deepEqual(points.map(p=>p.label),["pointPause","pointStage","pointStart"]);
  assert.equal(all(worshipCues({...week, cueSettings:{edits:{layout:["cueSending"]}}})).length,0);
});

test("a piano cue inside an ad does not highlight the host or slide operator's prompts for musicians", () => {
  const cues = worshipCues({...week,ads:[{phase:"start",title:"Example",piano:true},{phase:"end",title:"Other",piano:true}]});
  const related = role => all(cues,role).filter(p=>p.priority==="direct");
  assert.equal(related("mine").length,6);
  assert.equal(related("role:service").length,6);
  assert.deepEqual(related("role:music").map(p=>p.label),["pointOneMinute"]);
  assert.equal(related("role:prayer").length,0);
  assert.equal(related("").length,0);
});

const {displayCueFocus, weeklyCueRoles, pointMode} = load("src/lib/worship-cue-personal.ts");

test("the selected Sunday combines personal duties and the music rotation without inventing a live host", () => {
  const rows = worshipCues({...week, ads:[{phase:"start",title:"Piano",piano:true}],rosterPrayer:"Prayer"});
  const roles = weeklyCueRoles(week.day,[
    {day:"2027-01-10",task:"script"},{day:week.day,task:"adSlides"},{day:week.day,task:"music"},
    {day:week.day,task:"bulletin"},{day:week.day,task:"sermon"},
  ],true);
  assert.deepEqual([...roles],["slides","music"]);
  const mine = displayCueFocus(rows,["Prayer"],roles);
  assert.equal(mine.value,"mine");
  for (const key of ["cuePrayer","cuePraise","cueAnnouncements","cueClosing"]) assert.ok(mine.primary.has(key));
  assert.ok(!mine.primary.has("cueWelcome"));
  assert.deepEqual([...cueRunPoints(rows,mine).values()].flat().map(p=>p.priority),["other","direct","direct","direct","prepare","direct"]);
  assert.equal(displayCueFocus(rows,[],[]),null);
  assert.equal(displayCueFocus(rows,["Prayer"],roles,undefined,""),null);
  assert.equal(displayCueFocus(rows,[],["host"]).primary.has("cueWelcome"),true);
});

test("production positions distinguish direct tasks and handoffs without changing editable assignments", () => {
  const rows = worshipCues(week);
  for (const [position,levels] of Object.entries({
    "crew:sound":"dpd opd", "crew:camera":"opd odd", "crew:slides":"ood dpd",
    "role:music":"odp opo", "role:host":"ddd ddd", "role:prayer":"ooo ooo",
  })) {
    const view = displayCueFocus(rows,["Example"],["music"],undefined,position);
    const marks = [...cueRunPoints(rows,view).values()].flat().map(p=>p.priority[0]).join("");
    assert.equal(marks,levels.replace(" ",""),position);
    if (position.startsWith("crew:")) assert.equal(view.viewKey,"");
  }
});

test("a saved mode never hides points when no valid assignment is available", () => {
  assert.equal(pointMode(false,false,"only"),"all");
  assert.equal(pointMode(true,true),"all");
  assert.equal(pointMode(true,false),"focus");
  assert.equal(pointMode(true,true,"only"),"only");
  assert.equal(pointMode(true,false,"all"),"all");
  assert.equal(pointMode(true,false,"junk"),"focus");
});

test("server only projects my Sunday roles, ignores other players and fails open to the authorized sheet", async () => {
  let calls=0, access={teams:["music"], duties:[]};
  let result={day:week.day,self:"viewer",notes:["private"],rotation:[
    {member:"viewer",day:"2027-01-10"},{member:"another",day:week.day},
  ]};
  const {myCueRoster} = appModuleLoader({mocks:{
    "@/lib/supabase/worship-team-access":{myWorshipAccess:async()=>access},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{},supabase:{rpc:async name=>{
      calls++;
      assert.equal(name,"read_music_team_workspace");
      if (!result) throw Error("offline");
      return {data:result};
    }}})},
  }})("src/app/worship/cue/my-roster.ts");
  const read = () => myCueRoster(week.day,week.day,"viewer",true);
  assert.deepEqual([...(await read()).roles],[]);
  result.rotation.push({member:"viewer",day:week.day});
  const active=await read();
  assert.deepEqual([...active.roles],["music"]);
  assert.equal(active.lead,false);
  assert.doesNotMatch(JSON.stringify(active),/viewer|private|another/);
  assert.notEqual(active.preferenceKey,(await myCueRoster(week.day,week.day,"another")).preferenceKey);
  result=null;
  assert.deepEqual([...(await read()).roles],[]);
  access={teams:["service","music"],duties:[{day:week.day,task:"music"},{day:week.day,task:"script"}]};
  assert.equal((await read()).lead,true);
  assert.deepEqual([...(await read()).roles],["music","host"]);
  assert.deepEqual([...(await myCueRoster("2026-12-27",week.day,"viewer")).roles],[]);
  assert.equal(calls,4);
});
