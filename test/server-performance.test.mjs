import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function setup(t, enabled = true) {
  const previous = process.env.PERFORMANCE_LOGGING;
  if (enabled) process.env.PERFORMANCE_LOGGING = "1";
  else delete process.env.PERFORMANCE_LOGGING;
  t.after(() => {
    if (previous === undefined) delete process.env.PERFORMANCE_LOGGING;
    else process.env.PERFORMANCE_LOGGING = previous;
  });
  const logs = [];
  t.mock.method(console, "info", message => logs.push(JSON.parse(message)));
  const { measureServerWork: measure } = appModuleLoader()("src/lib/server-performance.ts");
  return { measure, logs };
}

test("performance logging is opt-in and preserves results and thrown errors", async t => {
  const { measure, logs } = setup(t, false);
  const value = { private: "not logged" };
  assert.equal(await measure("query.members", () => Promise.resolve(value)), value);
  const failure = new Error("private error");
  await assert.rejects(measure("page.members", () => { throw failure; }), error => error === failure);
  assert.equal(logs.length, 0);
});

test("performance spans correlate nested work and count only measured queries", async t => {
  const { measure, logs } = setup(t);
  await measure("page.members", async () => {
    await measure("auth.user", () => Promise.resolve({ error: null }));
    await Promise.all([
      measure("query.members", () => Promise.resolve({ data: [], error: null })),
      measure("query.groups", () => Promise.resolve({ data: [], error: null })),
    ]);
  });
  assert.equal(new Set(logs.map(row => row.traceId)).size, 1);
  assert.equal(logs.at(-1).spanCount, 4);
  assert.equal(logs.at(-1).measuredQueryCount, 2);
  assert.ok(logs.every(row => row.outcome === "ok" && row.durationMs >= 0));
  assert.ok(logs.slice(0, -1).every(row => !("spanCount" in row)));
});

test("concurrent root operations never share trace state", async t => {
  const { measure, logs } = setup(t);
  await Promise.all(["page.members", "page.groups"].map(operation => measure(operation, async () => {
    await new Promise(resolve => setTimeout(resolve, 2));
    await measure("query.groups", () => Promise.resolve(null));
  })));
  const roots = logs.filter(row => "spanCount" in row);
  assert.equal(roots.length, 2);
  assert.notEqual(roots[0].traceId, roots[1].traceId);
  assert.ok(roots.every(row => row.spanCount === 2 && row.measuredQueryCount === 1));
});

test("returned and thrown failures are classified without leaking payloads or labels", async t => {
  const { measure, logs } = setup(t);
  const secret = "sensitive-email-token-query";
  const result = { data: secret, error: { message: secret } };
  assert.equal(await measure(secret, () => Promise.resolve(result)), result);
  await measure("page.members", () => Promise.resolve({ status: "error", message: secret }));
  const failure = new Error(secret);
  await assert.rejects(measure("auth.user", async () => { throw failure; }), error => error === failure);
  assert.ok(logs.every(row => row.outcome === "error"));
  assert.equal(logs[0].operation, "other");
  assert.equal(JSON.stringify(logs).includes(secret), false);
});

test("logging failures do not replace application results or exceptions", async t => {
  const { measure } = setup(t);
  t.mock.method(console, "info", () => { throw new Error("log sink failed"); });
  assert.equal(await measure("page.members", async () => 42), 42);
  const failure = new Error("application failed");
  await assert.rejects(measure("page.members", async () => { throw failure; }), error => error === failure);
});

test("diagnostic classification does not invoke broken accessors into application failures", async t => {
  const { measure } = setup(t);
  const result = { get error() { throw new Error("unreadable"); } };
  assert.equal(await measure("query.members", async () => result), result);
});

test("query spans exclude skipped queries and reused attendance results", async t => {
  const { logs } = setup(t);
  const client = {
    from() {
      const query = {
        select() { return query; }, order() { return query; },
        then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); },
      };
      return query;
    },
    rpc() { return Promise.resolve({ data: [], error: null }); },
  };
  const { getDashboardData, getPublicDashboardData } = appModuleLoader()("src/lib/supabase/data.ts");
  await getDashboardData(client, undefined, { attendanceHistory: false, careFollowups: false, attendanceEvents: false });
  assert.deepEqual(logs.map(row => row.operation).sort(), ["query.groups", "query.members"]);
  logs.length = 0;
  await getPublicDashboardData(client, undefined, Promise.resolve([]), false);
  assert.deepEqual(logs.map(row => row.operation).sort(), ["query.common-groups", "query.common-members"]);
});
