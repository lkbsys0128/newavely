import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { setImmediate as settle } from "node:timers/promises";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";
const { interfaceKo } = loadTsModule("../src/lib/interface-messages.ts");

const source = readFileSync(new URL("../src/lib/visible-polling.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const panel = readFileSync(new URL("../src/components/prayer-generation-panel.tsx", import.meta.url), "utf8");
const effectStart = panel.indexOf('    if (!open || !generationEnabled || !selectedJobId || !["queued", "running"].includes(selectedJobStatus ?? "")) return;');
const effectEnd = panel.indexOf("\n  }, [open, generationEnabled, selectedJobId", effectStart);
assert.ok(effectStart > 0 && effectEnd > effectStart);
const effectCode = ts.transpileModule(`function effect() {${panel.slice(effectStart, effectEnd)}\n}\neffect();`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(initialVisibility = "visible") {
  let now = 0;
  let sequence = 0;
  let wakeups = 0;
  const timers = new Map();
  const listeners = new Set();
  const document = {
    visibilityState: initialVisibility,
    addEventListener: (event, fn) => { assert.equal(event, "visibilitychange"); listeners.add(fn); },
    removeEventListener: (event, fn) => { assert.equal(event, "visibilitychange"); listeners.delete(fn); },
  };
  const loaded = { exports: {} };
  const globals = { module: loaded, exports: loaded.exports, document,
    Date: { now: () => now },
    setTimeout: (fn, delay) => { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout: (id) => timers.delete(id),
  };
  new vm.Script(code).runInNewContext(globals);
  return {
    start: loaded.exports.startVisiblePolling, timers, listeners,
    get wakeups() { return wakeups; },
    effect(overrides = {}) {
      const notices = []; const accepted = []; let calls = 0;
      const stop = new vm.Script(effectCode).runInNewContext({ ...globals,
        startVisiblePolling: loaded.exports.startVisiblePolling,
        open: true, generationEnabled: true, selectedJobId: "fixture", selectedJobStatus: "running",
        pausedText: interfaceKo.uiPaused, checkFailedText: interfaceKo.uiCheckFailed, connectionFailedText: interfaceKo.uiConnectionFailed,
        activeJob: (job) => ["queued", "running"].includes(job.status), pollEpoch: 0,
        mutationPending: { current: false }, selectedId: { current: "fixture" },
        request: (work) => work(),
        actions: { getPrayerGenerationJob: async () => { calls++; return { ok: true, job: { id: "fixture", status: "running" } }; } },
        setPollNotice: (value) => notices.push(value), acceptJob: (job) => accepted.push(job),
        ...overrides,
      });
      return { stop, notices, accepted, get calls() { return calls; } };
    },
    visibility(value) { document.visibilityState = value; for (const listener of listeners) listener(); },
    async advance(ms) {
      const end = now + ms;
      let guard = 0;
      while (true) {
        const entry = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!entry) break;
        assert.ok(++guard < 1000, "no tight timer loop");
        now = entry[1].at; timers.delete(entry[0]); wakeups++;
        entry[1].fn();
        await settle();
      }
      now = end;
      await settle();
    },
  };
}

test("hidden for ten minutes has no timers or requests, then checks immediately", async () => {
  const f = fixture("hidden"); let calls = 0;
  const stop = f.start(async () => { calls++; return 8000; }, 5000);
  await f.advance(600_000);
  assert.equal(f.wakeups, 0); assert.equal(calls, 0); assert.equal(f.timers.size, 0);
  f.visibility("visible"); await f.advance(0);
  assert.equal(calls, 1); assert.equal(f.timers.size, 1);
  stop(); assert.equal(f.listeners.size, 0); assert.equal(f.timers.size, 0);
});

test("hiding removes scheduled work and short visibility changes preserve backoff", async () => {
  const f = fixture(); let calls = 0;
  const stop = f.start(async () => { calls++; return 30_000; }, 5000);
  await f.advance(5000); assert.equal(calls, 1);
  f.visibility("hidden"); assert.equal(f.timers.size, 0);
  await f.advance(1000); f.visibility("visible");
  await f.advance(28_999); assert.equal(calls, 1);
  await f.advance(1); assert.equal(calls, 2);
  stop();
});

test("repeated visibility events cannot overlap an in-flight poll", async () => {
  const f = fixture(); let calls = 0; let resolve;
  const stop = f.start(() => { calls++; return new Promise((done) => { resolve = done; }); }, 0);
  await f.advance(0);
  for (let i = 0; i < 10; i++) { f.visibility("hidden"); f.visibility("visible"); }
  await f.advance(60_000);
  assert.equal(calls, 1); assert.equal(f.timers.size, 0);
  resolve(8000); await f.advance(0);
  assert.equal(f.timers.size, 1);
  stop();
});

test("a poll finishing while hidden stays dormant until visible", async () => {
  const f = fixture(); let calls = 0; let resolve;
  const stop = f.start(() => { calls++; return new Promise((done) => { resolve = done; }); }, 0);
  await f.advance(0); f.visibility("hidden"); resolve(8000); await f.advance(0);
  await f.advance(60_000); assert.equal(f.timers.size, 0); assert.equal(calls, 1);
  f.visibility("visible"); await f.advance(0); assert.equal(calls, 2);
  stop(); resolve(8000); await f.advance(0); assert.equal(f.timers.size, 0);
});

test("cleanup during a request prevents late completion from restarting timers", async () => {
  const f = fixture(); let resolve;
  const stop = f.start(() => new Promise((done) => { resolve = done; }), 0);
  await f.advance(0); stop(); resolve(8000); await f.advance(0);
  f.visibility("hidden"); f.visibility("visible"); await f.advance(60_000);
  assert.equal(f.wakeups, 1); assert.equal(f.timers.size, 0); assert.equal(f.listeners.size, 0);
});

test("terminal results and unexpected callback failures clean up permanently", async () => {
  for (const poll of [async () => null, async () => { throw new Error("fixture"); }]) {
    const f = fixture(); f.start(poll, 0); await f.advance(0);
    f.visibility("hidden"); f.visibility("visible"); await f.advance(60_000);
    assert.equal(f.wakeups, 1); assert.equal(f.listeners.size, 0); assert.equal(f.timers.size, 0);
  }
});

test("prayer polling retains queue guards, bounded retries, expiry, and cleanup", () => {
  assert.match(panel, /requestTail\.current\.then\(work, work\)/);
  assert.match(panel, /request\(async \(\) => cancelled \|\| document\.visibilityState === "hidden" \|\| mutationPending\.current/);
  assert.match(panel, /20 \* 60_000/);
  assert.match(panel, /failures >= 5/);
  assert.match(panel, /Math\.min\(30_000, 5_000 \* 2 \*\* failures\)/);
  assert.match(panel, /cancelled = true; stopPolling\(\)/);
});

test("actual prayer effect resumes after hiding but never polls past the existing deadline", async () => {
  const f = fixture("hidden"); const effect = f.effect();
  await f.advance(600_000); assert.equal(effect.calls, 0); assert.equal(f.wakeups, 0);
  f.visibility("visible"); await f.advance(0); assert.equal(effect.calls, 1);
  f.visibility("hidden"); await f.advance(600_001);
  f.visibility("visible"); await f.advance(0);
  assert.equal(effect.calls, 1); assert.match(effect.notices.at(-1), /자동 상태 확인/);
  assert.equal(f.timers.size, 0); assert.equal(f.listeners.size, 0);
});

test("actual prayer effect rechecks visibility when a serialized request starts", async () => {
  const f = fixture(); let queued;
  const effect = f.effect({ request: (work) => new Promise((resolve) => { queued = () => resolve(work()); }) });
  await f.advance(5000); f.visibility("hidden"); queued(); await f.advance(0);
  assert.equal(effect.calls, 0); assert.equal(f.timers.size, 0);
  effect.stop();
});

test("actual prayer effect backs off and stops after five failures without new generation", async () => {
  const f = fixture(); let calls = 0;
  const effect = f.effect({ actions: { getPrayerGenerationJob: async () => { calls++; throw new Error("offline"); } } });
  await f.advance(125_000);
  assert.equal(calls, 5); assert.match(effect.notices.at(-1), /자동 상태 확인/);
  assert.equal(f.timers.size, 0); assert.equal(f.listeners.size, 0);
});

test("actual prayer effect ignores late responses after cleanup and stops at terminal states", async () => {
  for (const status of ["completed", "failed", "cancelled", "needs_input"]) {
    const f = fixture();
    const effect = f.effect({ actions: { getPrayerGenerationJob: async () => ({ ok: true, job: { id: "fixture", status } }) } });
    await f.advance(5000); assert.equal(effect.accepted[0].status, status); assert.equal(f.timers.size, 0);
  }
  const f = fixture(); let finish;
  const effect = f.effect({ actions: { getPrayerGenerationJob: () => new Promise((resolve) => { finish = resolve; }) } });
  await f.advance(5000); effect.stop(); finish({ ok: true, job: { id: "fixture", status: "completed" } });
  await f.advance(0); assert.equal(effect.accepted.length, 0); assert.equal(f.timers.size, 0);
});
