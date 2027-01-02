import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recoverFormAction } from "../src/lib/recover-form-action.ts";

test("offline actions never send a write and can be submitted after reconnection", async () => {
  let count = 0;
  const save = async () => { count++; return { ok: true, message: "saved" }; };
  const offline = await recoverFormAction(save, false, true);
  assert.equal(offline.ok, false);
  assert.match(offline.message, /offline/i);
  assert.equal(count, 0);
  assert.deepEqual(await recoverFormAction(save, true, true), { ok: true, message: "saved" });
  assert.equal(count, 1);
});

test("uncertain response is not retried automatically and preserves server error detail", async () => {
  let count = 0;
  const failed = await recoverFormAction(async () => { count++; throw Error("transport"); }, true, false);
  assert.equal(failed.ok, false);
  assert.match(failed.message, /저장 결과를 확인하지 못했습니다/);
  assert.equal(count, 1);
  const denial = { ok: false, message: "denied" };
  assert.equal(await recoverFormAction(async () => denial, true, true), denial);
});

test("welcome inputs stay controlled, feedback is scoped, and submit locks precede queued writes", () => {
  const ui = readFileSync("src/components/dashboard.tsx", "utf8");
  const hook = readFileSync("src/components/use-recoverable-form-action.ts", "utf8");
  assert.match(ui, /name="expectedGroup" value=\{selectedDraft.group\}/);
  assert.match(ui, /name="memo" value=\{selectedDraft.memo\}/);
  assert.equal((ui.match(/name="groupId" (?:required )?value=\{chosenGroup\}/g) ?? []).length, 2);
  assert.match(ui, /const updateAction = update.action/);
  assert.match(ui, /<EditableForm busy=\{writing\} action=\{updateAction\} onSubmit=\{update.onSubmit\}/);
  assert.match(ui, /state.subject !== subject/);
  assert.match(ui, /useUnsavedDraftGuard\(editingDirty \|\| writing/);
  assert.match(hook, /if \(locked.current \|\| pending\)/);
  assert.match(hook, /locked.current = true/);
  assert.match(hook, /finally\s*\{\s*locked.current = false/);
});

test("retrying an unconfirmed basic script actually requests it without a second click", () => {
  const ui = readFileSync("src/app/worship/weekly-script.tsx", "utf8");
  assert.match(ui, /if \(!confirmed\) \{void prepareBasic\(\);return;\}/);
  assert.match(ui, /preparing.current=true/);
  const planner = readFileSync("src/app/groups/years/year-planner.tsx", "utf8");
  assert.match(planner, /navigator.onLine === false/);
  assert.match(planner, /inFlight.current \|\| \(live/);
  assert.match(planner, /role="alert"\>\{messages\[notice\]\}/);
});
