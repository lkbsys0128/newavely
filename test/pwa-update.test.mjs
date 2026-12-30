import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const current = "a".repeat(40);
const next = "b".repeat(40);

function fixture(t, { standalone = true, ios = false, revision = current } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const state = { reloads: 0, blocked: false, fields: [], read: () => current };
  const document = Object.assign(new EventTarget(), {
    hidden: false, querySelector: () => state.blocked, querySelectorAll: () => state.fields,
  });
  const navigator = { onLine: true, standalone: ios };
  const window = Object.assign(new EventTarget(), {
    location: { reload: () => state.reloads++ },
    matchMedia: query => ({ matches: standalone && query === "(display-mode: standalone)" }),
    setTimeout, clearTimeout,
  });
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe() { state.mutate = this.fn; }
    disconnect() { state.mutate = undefined; }
  }
  class Element {
    matches() { return true; }
    closest() { return null; }
  }
  const globals = { window, document, navigator, MutationObserver, Event, AbortController, Element,
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      const revision = await state.read();
      return { ok: true, json: async () => ({ revision }) };
    },
  };
  const { watchPwaUpdates, holdPwaUpdate } = appModuleLoader({ globals })("src/lib/pwa-update.ts");
  const stop = watchPwaUpdates(revision);
  t.after(() => stop?.());
  return Object.assign(state, {
    calls, holdPwaUpdate, stop,
    edit() {
      const field = new Element();
      this.fields.push(field);
      const event = new Event("input");
      Object.defineProperty(event, "target", { value: field });
      document.dispatchEvent(event);
    },
    async tick(ms = 500) {
      t.mock.timers.tick(ms);
      await new Promise(resolve => setImmediate(resolve));
    },
    hide(hidden = true) {
      document.hidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    resume() { this.hide(); this.hide(false); },
    network(online) {
      navigator.onLine = online;
      window.dispatchEvent(new Event(online ? "online" : "offline"));
    },
    page(name) { window.dispatchEvent(new Event(name)); },
  });
}

test("regular browser tabs or builds without a revision never check", async t => {
  for (const options of [{ standalone: false }, { revision: "" }]) {
    await t.test(JSON.stringify(options), async t => {
      const f = fixture(t, options);
      f.resume();
      await f.tick();
      assert.equal(f.calls.length, 0);
    });
  }
});

test("no polling or launch check; coalesce resume events, reload only on a different valid build", async t => {
  const f = fixture(t);
  f.page("pageshow");
  await f.tick(600000);
  f.hide();
  await f.tick(3600000);
  assert.equal(f.calls.length, 0);
  f.hide(false);
  f.page("pageshow");
  f.resume();
  await f.tick();
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.equal(call.url, "/api/release-features");
  assert.equal(call.cache, "no-store");
  assert.equal(call.credentials, "omit");
  for (const value of [null, "invalid", current, next]) {
    f.read = () => value;
    f.page("pagehide");
    f.page("pageshow");
    await f.tick();
    assert.equal(f.reloads, Number(value === next));
  }
  f.network(true);
  await f.tick(3600000);
  assert.equal(f.calls.length, 5);
  assert.equal(f.reloads, 1);
});

test("iOS standalone waits for connectivity and retries a failed check only once", async t => {
  const f = fixture(t, { standalone: false, ios: true });
  f.network(false);
  f.resume();
  await f.tick();
  assert.equal(f.calls.length, 0);
  f.read = () => { throw new Error("offline"); };
  f.network(true);
  await f.tick();
  await f.tick(3000);
  await f.tick(600000);
  assert.equal(f.calls.length, 2);
  assert.equal(f.reloads, 0);
  f.read = () => next;
  f.resume();
  await f.tick();
  assert.equal(f.reloads, 1);
});

test("a late response cannot refresh a hidden or disposed document", async t => {
  const f = fixture(t);
  let finish;
  f.read = () => new Promise(resolve => { finish = resolve; });
  for (const cancel of [() => f.hide(), f.stop]) {
    f.resume();
    await f.tick();
    cancel();
    assert.ok(f.calls.at(-1).signal.aborted);
    finish(next);
    await f.tick();
    assert.equal(f.reloads, 0);
  }
  f.resume();
  await f.tick();
  assert.equal(f.calls.length, 2);
});

test("drafts, a save starting during fetch, and an open editor all defer the same update", async t => {
  const f = fixture(t);
  const saved = f.holdPwaUpdate();
  let finished;
  f.read = () => { finished = f.holdPwaUpdate(); return next; };
  f.resume();
  await f.tick();
  saved();
  await f.tick();
  assert.equal(f.reloads, 0);
  f.blocked = true;
  finished();
  await f.tick();
  assert.equal(f.reloads, 0);
  f.blocked = false;
  f.mutate();
  await f.tick();
  assert.equal(f.reloads, 1);
  assert.equal(f.calls.length, 1);
});

test("an untracked field edited while fetching stays protected until removed", async t => {
  const f = fixture(t);
  f.read = () => { f.edit(); return next; };
  f.resume();
  await f.tick();
  assert.equal(f.reloads, 0);
  f.fields = [];
  f.mutate();
  await f.tick();
  assert.equal(f.reloads, 1);
});

test("an update deferred by an editor is discarded if a new resume sees a rollback", async t => {
  const f = fixture(t);
  const release = f.holdPwaUpdate();
  f.read = () => next;
  f.resume();
  await f.tick();
  f.hide();
  release();
  f.read = () => current;
  await f.tick();
  f.hide(false);
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.equal(f.reloads, 0);
});
