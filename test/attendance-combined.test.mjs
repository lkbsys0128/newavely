import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { z } from "zod";

const actions = readFileSync(new URL("../src/app/actions.ts", import.meta.url), "utf8");
const source = actions.slice(actions.indexOf("export async function toggleBothAttendance("), actions.indexOf("export async function updateAttendanceReason("));
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const memberId = "33333333-3333-4333-8333-333333333333";

function setup({ denied = false, failWrite = false, delegated = false } = {}) {
  const calls = [];
  let permission, checkedMember, refreshed = false;
  const supabase = { rpc: async (name, args) => { calls.push({ name, args }); return { error: failWrite ? new Error("write rejected") : null }; } };
  const context = vm.createContext({ exports: {}, z,
    getAuthorizedCurrentMember: async (value) => { permission = value; return { supabase, delegated, currentMember: { id: "actor", role: "staff" } }; },
    assertCanManageAttendanceForMember: async ({ targetMemberId }) => { checkedMember = targetMemberId; if (denied) throw new Error("outside own group"); },
    revalidateAttendanceData: (id) => { assert.equal(id,memberId); refreshed = true; },
  });
  vm.runInContext(code, context);
  return { run: (present, eventIds = ids) => context.exports.toggleBothAttendance(memberId, eventIds, present),
    single: () => context.exports.toggleAttendance(memberId,ids[0],true), calls,
    state: () => ({ permission, checkedMember, refreshed }) };
}
test("combined attendance delegates one atomic RPC after checking member scope", async () => {
  const app = setup(); await app.run(true);
  assert.equal(app.calls.length,1);
  assert.equal(app.calls[0].name,"set_member_attendance");
  assert.deepEqual(JSON.parse(JSON.stringify(app.calls[0].args)),{p_member_id:memberId,p_event_ids:ids,p_present:true});
  assert.deepEqual(app.state(),{permission:"attendance:write",checkedMember:memberId,refreshed:true});
});
test("single attendance uses the same atomic path", async () => {
  const app=setup(); await app.single(); assert.equal(app.calls.length,1); assert.equal(app.calls[0].args.p_event_ids.length,1);
});
test("explicit all-group access uses the delegated RPC for single and paired checks", async () => {
  const app = setup({ delegated: true, denied: true });
  await app.single();
  await app.run(false);
  assert.deepEqual(app.calls.map(call => call.name), ["set_delegated_attendance", "set_delegated_attendance"]);
  assert.deepEqual(app.state(), { permission: "attendance:write", checkedMember: undefined, refreshed: true });
});
test("out-of-group request cannot reach the RPC", async () => {
  const app=setup({denied:true}); await assert.rejects(app.run(true),/outside own group/); assert.equal(app.calls.length,0);
});
test("duplicate or malformed event IDs are rejected before calling the RPC", async () => {
  const app=setup(); await assert.rejects(app.run(true,[ids[0],ids[0]])); await assert.rejects(app.run(true,["bad",ids[0]])); assert.equal(app.calls.length,0);
});
test("failed RPC does not refresh or fall back to non-atomic writes", async () => {
  const app=setup({failWrite:true}); await assert.rejects(app.run(true),/write rejected/); assert.equal(app.state().refreshed,false);
  assert.doesNotMatch(source,/\.upsert\(|writeAuditLog/);
});
test("roster refresh and optimistic member isolation remain enabled", () => {
  const ui=readFileSync(new URL("../src/components/dashboard.tsx",import.meta.url),"utf8");
  assert.match(ui,/startRosterRefresh\(\(\) => router.refresh\(\)\)/);
  assert.match(ui,/\[localMembers, setLocalMembers\] = useOptimistic\(members\)/);
});
