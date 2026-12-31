import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

const { roles, hasPermission } = loadTsModule("../src/lib/rbac.ts");
const { assertRegisteredMember } = loadTsModule("../src/lib/registration-access.ts");
const source = readFileSync(new URL("../src/app/actions.ts", import.meta.url), "utf8");
const action = source.slice(source.indexOf("export async function toggleLeaderExtraAttendance("), source.indexOf("export async function deactivateMember("));
const compiled = ts.transpileModule(action.replace("export async", "async"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup({ role = "welcome", status = "active", error = null } = {}) {
  const calls = [];
  const context = vm.createContext({
    getAuthorizedCurrentMember: async (permission) => {
      assertRegisteredMember({ status });
      if (!hasPermission(role, permission)) throw new Error("Forbidden");
      return { supabase: { rpc(name, params) { calls.push([name, {...params}]); return { error }; } } };
    },
    leaderExtraAttendanceSchema: { parse: (value) => value },
    revalidateAppData() { calls.push("refresh"); },
  });
  vm.runInContext(compiled, context);
  return { run: (present = true) => context.toggleLeaderExtraAttendance("target", "event", present), calls };
}

for (const role of roles) {
  test(`extra leader attendance role boundary: ${role}`, async () => {
    const state = setup({ role });
    if (["owner", "admin", "welcome"].includes(role)) {
      await state.run();
      assert.deepEqual(state.calls, [["set_leader_attendance", {
        p_member_id: "target", p_event_id: "event", p_present: true,
      }], "refresh"]);
    } else {
      await assert.rejects(state.run(), /Forbidden/);
      assert.deepEqual(state.calls, []);
    }
  });
}

for (const status of ["new", "inactive"]) {
  test(`unregistered ${status} welcome cannot call the RPC`, async () => {
    const state = setup({ status });
    await assert.rejects(state.run(), /승인/);
    assert.deepEqual(state.calls, []);
  });
}

test("server propagates a failed write without leaking the database message", async () => {
  const state = setup({ error: new Error("private detail") });
  await assert.rejects(state.run(false), { message: "Leader attendance save failed" });
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0][1].p_present, false);
});
