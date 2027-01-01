import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const panel = readFileSync(new URL("../src/components/prayer-generation-panel.tsx", import.meta.url), "utf8");
const start = panel.indexOf("  const refreshJobs = useCallback(async () => {");
const end = panel.indexOf("  }, [acceptJob, request, actions, targetId, targetVersion, loadFailedText]);", start);
assert.ok(start > 0 && end > start);
const body = panel.slice(start + "  const refreshJobs = useCallback(async () => {".length, end);

function fixture(work) {
  const loading = [], notices = [], lists = [];
  const mounted = { current: true }, listPending = { current: false };
  const refresh = new vm.Script(`(async () => {${body}})`).runInNewContext({
    loadFailedText: "Could not load requests", mounted, listPending, mutationPending: { current: false }, submission: { current: null },
    targetId: undefined, targetVersion: undefined, selectedId: { current: null }, draftTouched: { current: false },
    setLoading: value => loading.push(value), setNotice: value => notices.push(value),
    setJobs: value => lists.push(value), activeJob: () => false,
    request: callback => Promise.resolve().then(callback),
    actions: { listOwnPrayerGenerationJobs: work },
  });
  return { refresh, loading, notices, lists, mounted, listPending };
}

test("list refresh deduplicates callers and marks loading when queued work starts", async () => {
  let finish; let calls = 0;
  const f = fixture(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const first = f.refresh(); const second = f.refresh();
  assert.deepEqual(f.loading, []); assert.equal(f.listPending.current, true);
  await Promise.resolve(); assert.equal(calls, 1); assert.deepEqual(f.loading, [true]);
  finish({ ok: true, jobs: [] }); await Promise.all([first, second]);
  assert.deepEqual(f.loading, [true, false]); assert.equal(f.listPending.current, false);
  assert.equal(f.lists.length, 1);
});

test("a queued list read is skipped after unmount", async () => {
  const f = fixture(() => { throw new Error("must not request"); });
  const pending = f.refresh(); f.mounted.current = false; await pending;
  assert.deepEqual(f.loading, []); assert.deepEqual(f.notices, []);
  assert.equal(f.listPending.current, false);
});

test("failed list reads release their lock and allow a later refresh", async () => {
  let calls = 0;
  const f = fixture(async () => { if (++calls === 1) throw new Error("fixture offline"); return { ok: true, jobs: [] }; });
  await f.refresh(); assert.equal(f.listPending.current, false); assert.equal(f.notices[0].error, true);
  await f.refresh(); assert.equal(calls, 2); assert.equal(f.lists.length, 1);
  assert.deepEqual(f.loading, [true, false, true, false]);
});
