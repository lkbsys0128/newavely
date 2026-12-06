import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

// VM-transpiled application modules must not share a process with PGlite's WASM runtime.
test("first login reads only and does not create a roster member", async () => {
  const calls = [];
  const client = { from(table) { calls.push(table); const q = { select() { return q; }, eq() { return q; }, maybeSingle: async () => ({ data: null, error: null }) }; return q; } };
  const { getOrCreateCurrentMember } = appModuleLoader()("src/lib/supabase/data.ts");
  const result = await getOrCreateCurrentMember(client, { id: "06400000-0000-4000-8000-000000000001", email: "first@example.test", name: "First" });
  assert.equal(result.id, ""); assert.equal(result.status, "new"); assert.equal(result.needsOnboarding, true);
  assert.deepEqual(calls, ["deleted_auth_users", "members"]);
});
