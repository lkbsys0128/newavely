import assert from "node:assert/strict";
import test from "node:test";
import { simulateReads } from "./helpers/visible-reads.mjs";

test("strict remount, stale global versions, offline and failed refreshes preserve the last valid choice", async t => {
  const m = simulateReads(t, async (_, i) => {
    if (i < 3) throw new Error("temporary");
    return { preference: "off", version: 1 };
  });
  m.season()();
  const stop = m.season();
  await m.advance(299000);
  m.online(false);
  await m.advance(60000);
  assert.equal(m.calls.length, 0);
  m.online(true);
  await m.advance(179000);
  assert.equal(m.updates.length, 0);
  await m.advance(1000);
  assert.deepEqual(m.calls.map(c => c.time - m.calls[0].time), [0,60000,180000]);
  assert.equal(m.updates.length, 1);
  assert.equal(m.updates[0].preference, "on");
  stop();
  await m.advance(600000);
  assert.equal(m.calls.length, 3);
});

test("idle global setting and home badge slow down without slowing live reads", async t => {
  const m = simulateReads(t);
  const stops = [m.season(), m.badge(), m.privateRead("board", 15000),
    m.privateRead("roster", 20000), m.privateRead("worship_status", 30000)];
  function counts() {
    const result = {};
    for (const call of m.calls) {
      const op = call.body ? JSON.parse(call.body).op : "theme";
      result[op] = (result[op] ?? 0) + 1;
      assert.equal(call.credentials, call.body ? "same-origin" : "omit");
      assert.equal(call.cache, "no-store");
    }
    return result;
  }
  await m.advance(600000);
  assert.deepEqual(counts(), { sessions: 6, board: 41, roster: 31, worship_status: 21, theme: 2 });
  await m.advance(3000000);
  const hour = { sessions: 31, board: 241, roster: 181, worship_status: 121, theme: 12 };
  assert.deepEqual(counts(), hour);
  m.hide(true);
  await m.advance(3600000);
  assert.deepEqual(counts(), hour);
  m.hide(false);
  await m.advance(200);
  for (let i = 0; i < 5; i++) {
    m.hide(true);
    m.hide(false);
    await m.advance(20);
  }
  await m.advance(200);
  assert.deepEqual(counts(), { sessions: 33, board: 243, roster: 183, worship_status: 123, theme: 13 });
  stops.forEach(stop => stop());
});

test("concurrent accounts never share a read, and manual remount does not wait for a poll", async t => {
  const m = simulateReads(t, async ({body}) => ({ owner: JSON.parse(body).account }));
  const other = { account: "second", member: "second-member" };
  const first = m.privateRead("prayer_attendance_view", 20000);
  const second = m.privateRead("prayer_attendance_view", 20000, 0, other);
  await m.advance(1000);
  first();
  const reload = m.privateRead("prayer_attendance_view", 20000, 0, other);
  await m.advance(0);
  assert.equal(m.calls.length, 3);
  assert.deepEqual(m.updates.map(r => r.data.owner), ["account", "second", "second"]);
  for (const result of m.updates) assert.equal(JSON.parse(result.key)[0].account, result.data.owner);
  second();
  reload();
});

test("today's group keeps minute checks, even while waiting, then backs off when idle", async t => {
  const m = simulateReads(t, async (_, i) => ({
    items: i <= 2 ? [{ kind: "group", today: true, state: i === 1 ? "waiting" : "open" }] : [],
  }));
  const stop = m.badge();
  await m.advance(240000);
  assert.deepEqual(m.calls.map(c => c.time - m.calls[0].time), [0,60000,120000,240000]);
  stop();
});

test("hiding and disposing abort reads; stale account responses cannot repopulate cleared state", async t => {
  const pending = [];
  const m = simulateReads(t, () => new Promise(resolve => pending.push(resolve)));
  const stop = m.privateRead("board", 15000);
  await m.advance(1000);
  m.hide(true);
  assert.ok(m.calls[0].signal.aborted);
  assert.deepEqual(m.updates, [undefined]);
  m.hide(false);
  await m.advance(150);
  pending[1]({ value: "new" });
  pending[0]({ value: "old" });
  await m.advance(0);
  assert.equal(m.updates.at(-1).data.value, "new");
  await m.advance(15000);
  stop();
  assert.ok(m.calls[2].signal.aborted);
  pending[2]({ value: "late" });
  await m.advance(30000);
  assert.equal(m.updates.length, 2);
  assert.equal(m.calls.length, 3);
});

test("search stays debounced and one-shot, with a fresh read after offline resume", async t => {
  const m = simulateReads(t);
  const stop = m.privateRead("prayer_attendance_find", 0, 250);
  await m.advance(249);
  assert.equal(m.calls.length, 0);
  await m.advance(60000);
  assert.equal(m.calls.length, 1);
  m.online(false);
  m.hide(true);
  m.hide(false);
  await m.advance(10000);
  assert.equal(m.calls.length, 1);
  m.online(true);
  await m.advance(30000);
  assert.equal(m.calls.length, 2);
  stop();
});

test("timeouts do not overlap and repeated failures back off, then reset on success", async t => {
  const m = simulateReads(t, async ({signal}, i) => {
    if (i === 1) return new Promise((_, reject) => signal.addEventListener("abort", reject));
    if (i === 2) throw new Error("temporary");
    return {};
  });
  const stop = m.privateRead("board", 15000);
  await m.advance(75000);
  assert.deepEqual(m.calls.map(c => c.time - m.calls[0].time), [0,30000,60000,75000]);
  stop();
});
