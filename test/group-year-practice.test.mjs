import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { startPractice, applyPractice, resumePractice } = load("src/lib/group-year-practice.ts");
const { prepareDraft, openLivePlan, move } = load("src/lib/group-years.ts");
const date = "2026-12-29T20:30:00.000Z";

test("only controller-authorized owners and matching admins/staff can open practice; production keeps its own loader", async () => {
  const practice = () => null, live = () => null;
  let role = "admin", id = "fixture", authorized = true, reads = 0;
  const env = { ROLE_LAB_ENABLED:"true" };
  const { default: page } = appModuleLoader({
    globals: { process: { env } },
    mocks: {
      "./year-practice": { YearPractice: practice }, "./year-planner": { YearPlanner: live },
      "@/components/language-provider": {},
      "next/navigation": { redirect(path){ throw Error(path); } },
      "@/lib/supabase/render-navigation": { getRenderNavigation: async () => ({ role }) },
      "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user:{id}, supabase:{
        rpc: async name => { reads++; assert.equal(name,"read_group_year"); return {data:startPractice(true).state}; },
      } }) },
      "@/lib/role-lab-server": { getRoleLabController: async () => authorized ? {
        token:{ owner:"controller", nonce:"local" }, config:{ identities:[{authUserId:"fixture",role:"admin"},{authUserId:"staff-fixture",role:"staff"}] },
      } : null },
    },
  })("src/app/groups/years/page.tsx");
  const admin = (await page()).props.children;
  assert.equal(admin.type, practice);
  assert.equal(admin.props.owner, false);
  assert.equal(admin.props.draftOnly, false);
  role = "staff";
  await assert.rejects(page(), /role-lab/);
  id = "staff-fixture";
  const staff = (await page()).props.children;
  assert.equal(staff.type, practice);
  assert.equal(staff.props.draftOnly, true);
  id = "fixture";
  role = "member";
  await assert.rejects(page(), /groups/);
  role = "owner";
  await assert.rejects(page(), /role-lab/);
  id = "controller";
  const owner = (await page()).props.children;
  assert.equal(owner.type, practice);
  assert.notEqual(owner.props.scope, admin.props.scope);
  authorized = false;
  await assert.rejects(page(), /role-lab/);
  assert.equal(reads, 0);
  env.ROLE_LAB_ENABLED = "false";
  assert.equal((await page()).props.children.type, live);
  assert.equal(reads, 1);
  role = "staff";
  id = "staff-fixture";
  assert.equal((await page()).props.children.props.draftOnly, true);
  assert.equal(reads, 2);
});

test("practice activates the saved plan, changes only fictional roles, and reopens with edits", () => {
  const original = startPractice(true);
  const draft = prepareDraft(original.state);
  const first = { action: "activate", draft, date };
  const live = applyPractice(original, first);
  assert.equal(live.state.year, 2027);
  assert.equal(live.state.members.map(m => m.role).join(), "member,member,staff,staff,staff,member,member,member");
  assert.equal(live.state.members[1].groupId, null);
  assert.equal(live.history.get(live.state.archives[0].id).members[0].role, "staff");
  const second = { action: "revise", date, draft: move(openLivePlan(live.state), "demo-6", draft.names[1], "member") };
  const { practice: reopened } = resumePractice(true, JSON.stringify([first, second]));
  assert.equal(reopened.state.members[6].groupId, live.state.groups[1].id);
  assert.equal(reopened.state.year, 2027);
  assert.equal(reopened.history.size, 1);
  assert.equal(resumePractice(true, null).practice.state.year, 2026);
  assert.equal(original.state.members[0].role, "staff");
});

test("practice preserves a later draft, requires re-review, and rejects bad data", () => {
  const seed = startPractice(false);
  const draft = prepareDraft(seed.state);
  const live = applyPractice(seed, {action:"activate", date, draft});
  const saved = applyPractice(live, {action:"save", date, draft});
  const changed = applyPractice(saved, {action:"revise", date, draft:move(openLivePlan(saved.state), "demo-6", draft.names[1], "assistant")});
  assert.equal(changed.state.stale, true);
  assert.equal(changed.state.members[6].role, "assistant");
  assert.deepEqual(changed.state.draft, draft.rows);
  assert.throws(() => applyPractice(changed, {action:"activate", date, draft}));
  assert.throws(() => resumePractice(false, JSON.stringify([{action:"save", date, draft:move(draft,"demo-0","", "owner")}])));
  assert.throws(() => applyPractice(live,{action:"revise",date,draft:move(openLivePlan(live.state),"demo-3","","hold")}));
});

test("role lab never runs real year actions, even with a valid payload", async () => {
  const actions = appModuleLoader({
    globals: { process: { env: {ROLE_LAB_ENABLED:"true"} } },
    mocks: { "next/cache": {}, "@/lib/supabase/request-auth": {getRequestAuth(){ assert.fail("Unexpected DB access"); }} },
  })("src/app/groups/years/actions.ts");
  const id = crypto.randomUUID();
  assert.equal(await actions.loadHistory(id), null);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  assert.equal(await actions.loadYearAttendance({ start: yesterday, end: yesterday }), null);
  assert.equal(await actions.manageYear({ action:"activate", revision:id, year:2027, basis:"a".repeat(32), confirm:"2027" }), "denied");
});

test("staff cannot use the attendance server action to infer other groups' attendance", async () => {
  let reads = 0;
  const { loadYearAttendance } = appModuleLoader({ mocks: {
    "next/cache": {},
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user:{id:"staff"}, supabase:{
      rpc:async name => { reads++; assert.equal(name,"read_group_year"); return {data:{draftOnly:true,members:[{id:"candidate"}]}}; },
      from(){ assert.fail("Staff must not read attendance for the planning roster"); },
    } }) },
  } })("src/app/groups/years/actions.ts");
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0,10);
  assert.equal(await loadYearAttendance({start:yesterday,end:yesterday}), null);
  assert.equal(reads,1);
});

test("staff planner renders the shared draft but not transition, live edits, archives, or attendance controls", async () => {
  const React = await import("react");
  const {renderToStaticMarkup} = await import("react-dom/server");
  const {YearPlanner} = appModuleLoader({mocks:{
    "next/link":{__esModule:true,default:({children}) => React.createElement("a",null,children)},
    "@/components/collection-heading":{CollectionHeading:({title,children}) => React.createElement("header",null,title,children)},
    "@/components/language-provider":{useLanguage:()=>({locale:"en",t:key=>key})},
    "@/components/editor-close-button":{EditorCloseButton:()=>null},
    "./actions":{},
  }})("src/app/groups/years/year-planner.tsx");
  const full=startPractice(true).state;
  const staff={...full,owner:false,draftOnly:true};
  const render = state => renderToStaticMarkup(React.createElement(YearPlanner,{initial:state}));
  const html=render(staff);
  assert.match(html,/An administrator must finalize it/);
  assert.match(html,/planSave/);
  assert.doesNotMatch(html,/planReview|planLiveTab|Plan or archive|Show rates|Attendance period/);
  const admin=render(full);
  assert.match(admin,/planReview|planSave/);
  assert.match(admin,/Plan or archive/);
  assert.match(admin,/Show rates/);
});
