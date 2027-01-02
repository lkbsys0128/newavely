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
  const related = role => all(cues,role).filter(p=>p.related);
  assert.equal(related("mine").length,6);
  assert.equal(related("role:service").length,6);
  assert.deepEqual(related("role:music").map(p=>p.label),["pointOneMinute"]);
  assert.equal(related("role:prayer").length,0);
  assert.equal(related("").length,0);
});
