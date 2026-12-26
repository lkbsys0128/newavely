import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { assess, dailyCPU, monitor, report, usageWindow } from "../scripts/hobby-usage.mjs";

const now = new Date("2026-12-26T11:17:00Z");
const window = usageWindow(now);
const days = (seconds = 300) => Array(31).fill(seconds);

function billing(values = days()) {
  const services = quantity => [
    { category: "usage", product: "fluidActiveCpuTime", name: "Fluid Active CPU", unit: "ms", quantity: quantity * 1000 },
    { category: "usage", product: "buildCpu", name: "Build CPU", unit: "hours", quantity: 12345 },
    { category: "subscription", name: "Active CPU", unit: "hours", quantity: 2468 },
  ];
  return {
    context: "private-team",
    period: { from: "2026-11-25T08:00:00.000Z", to: "2026-12-26T08:00:00.000Z" },
    services: services(values.reduce((a,b) => a+b, 0)),
    breakdown: { period: "daily", data: values.map((value, i) => ({
      periodKey: new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0,10), services: services(value),
    })).reverse() },
  };
}

test("billing query uses 31 closed Seattle dates including the prior rolling baseline across DST", () => {
  assert.deepEqual(window, { since: "2026-11-25", until: "2026-12-25" });
  assert.deepEqual(usageWindow(new Date("2026-03-09T06:59:00Z")), { since: "2026-02-05", until: "2026-03-07" });
  assert.deepEqual(usageWindow(new Date("2026-11-02T08:01:00Z")), { since: "2026-10-02", until: "2026-11-01" });
  const result = monitor(now, args => {
    if (args[0] === "api") throw Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
    assert.deepEqual(args, ["billing","usage","--scope","newave-hub","--since",window.since,"--until",window.until,"--breakdown","daily","--json"]);
    return JSON.stringify(billing());
  });
  assert.equal(result.alert, false);
  assert.match(result.summary, /유지 가능/);
  assert.doesNotMatch(result.summary, /private-team|12345|2468|300000|fluidActiveCpuTime/);
});

test("counts only measured CPU, handles split rows and units, never converts missing data to zero", () => {
  const data = billing();
  const first = data.breakdown.data[0].services;
  first[0].quantity = 120000;
  first.push({ ...first[0], quantity: 0.05, unit: "CPU-hours", included: true });
  assert.deepEqual(dailyCPU(data, window), days());
  assert.deepEqual(dailyCPU(billing(days(0)), window), days(0));
  for (const breakData of [
    d => d.breakdown.data.pop(),
    d => d.breakdown.data[0].periodKey = d.breakdown.data[1].periodKey,
    d => d.breakdown.data[0].services.shift(),
    d => d.services[0].unit = "GB-hr",
    d => d.services[0].quantity = null,
    d => d.breakdown.data[0].services[0].quantity = -1,
    d => d.services[0].quantity++,
    d => d.period.from = d.period.to,
  ]) {
    const broken = billing();
    breakData(broken);
    assert.throws(() => dailyCPU(broken, window));
  }
  assert.throws(() => monitor(now, () => "not JSON"));
  assert.throws(() => monitor(now, () => { throw new Error("403"); }));
});

test("Hobby CLI allowances use raw hourly CPU and ignore the 3x increase and unrelated meters", () => {
  const { period, breakdown } = billing();
  const periods = breakdown.data.map(({ periodKey }) => ({ periodKey, used: 0.15 }));
  const cpu = { product: "active-cpu", metric: "fluid_cpu_duration", used: 4.65, unit: "hours", included: 4, limit: 12, periods };
  const data = { plan: "hobby", period, breakdown: "daily", allowances: [cpu, { product: "cdn-requests" }] };
  assert.deepEqual(dailyCPU(data, window), days(540));
  const result = monitor(now, args => {
    if (args[0] === "api") throw Object.assign(new Error("unavailable"), { status: 1 });
    return JSON.stringify(data);
  }, true);
  assert.equal(result.alert, true);
  assert.match(result.summary, /기본 한도 도달/);
  for (const corrupt of [
    d => d.allowances.push(cpu),
    d => d.allowances[0].periods.pop(),
    d => d.allowances[0].periods[0].used = null,
    d => d.allowances[0].periods[0].periodKey = periods[1].periodKey,
    d => d.allowances[0].metric = "fluid_duration",
    d => d.allowances[0].unit = "GB-hour",
    d => d.allowances[0].used = 0,
  ]) {
    const broken = structuredClone(data);
    corrupt(broken);
    assert.throws(() => dailyCPU(broken, window));
  }
});

function hourly(input) {
  const { from, to, metric, format, granularity } = JSON.parse(input);
  assert.equal(metric, "fluid_cpu_duration");
  assert.equal(format, "timeseries");
  assert.deepEqual(granularity, { unit: "hour", step: 1 });
  const times = Array.from({length: (Date.parse(to) - Date.parse(from)) / 3600000}, (_, i) =>
    new Date(Date.parse(from) + i * 3600000).toISOString());
  return { metric: { slug: metric, unit: { kind: "duration", name: "millisecond" } },
    results: { format, times, totalValue: times.length * 20000, views: { total: { results: [{ values: times.map(() => 20000) }] } } } };
}

test("one hourly series covers 23 and 25 hour Seattle days with no duplicate data", () => {
  for (const [date, hours] of [["2026-03-09", 23], ["2026-11-02", 25]]) {
    const run = new Date(date + "T12:00:00Z");
    let count = 0;
    const result = monitor(run, (args, input) => {
      count++;
      assert.deepEqual(args, ["api","/v1/usage-metrics/query","--scope","newave-hub","--input","-","--raw"]);
      const data = hourly(input);
      assert.equal(data.results.times.length, 30*24 + hours);
      return JSON.stringify(data);
    }, true);
    assert.equal(count, 1);
    const expected = days(480);
    expected[30] = hours * 20;
    assert.deepEqual(result, report(expected, usageWindow(run).until, true));
  }
  const corrupt = change => () => monitor(now, (_, input) => {
    const data = hourly(input);
    change(data);
    return JSON.stringify(data);
  });
  assert.throws(corrupt(d => d.metric.slug = "fluid_duration"), /CPU metric unavailable/);
  assert.throws(corrupt(d => d.results.totalValue = null), /Invalid CPU/);
  assert.throws(corrupt(d => d.results.totalValue = 1), /Inconsistent CPU/);
});

test("unaligned periods use only independent verified totals and never infer missing trends", () => {
  const ranges = [];
  function read(args, input, change = () => {}) {
    if (input) {
      const obj = hourly(input);
      obj.results.times[0] = obj.results.times[1];
      return JSON.stringify(obj);
    }
    const since = args[args.indexOf("--since") + 1];
    ranges.push(since);
    const period = { from: since + "T08:00:00Z", to: billing().period.to };
    const cpu = { product: "active-cpu", metric: "fluid_cpu_duration", unit: "hours", used: since === "2026-12-19" ? 1 : 4, periods: [] };
    const data = { plan: "hobby", period, breakdown: "daily", allowances: [cpu] };
    change(data);
    return JSON.stringify(data);
  }
  const result = monitor(now, read);
  assert.deepEqual(ranges, ["2026-11-25","2026-11-26","2026-12-19"]);
  assert.ok(result.alert);
  assert.match(result.summary, /기본 한도 도달/);
  assert.match(result.summary, /급증: 미확인/);
  const corrupt = change => () => monitor(now, (args, input) => read(args, input, change));
  assert.throws(corrupt(d => d.period.from = d.period.to), /Unexpected date range/);
  assert.throws(corrupt(d => d.allowances[0].used = null), /Invalid CPU/);
  assert.throws(corrupt(() => { throw new Error("403"); }), /403/);
});

test("rolling budget excludes day 31, distinguishes current usage and forecast, and alerts on new levels", () => {
  for (const [daily, month, week] of [[239,0,0],[240,1,0],[360,2,1],[432,3,1],[480,4,2]]) {
    const values = days(daily);
    values[0] = 0;
    const result = assess(values);
    assert.equal(result.month, daily * 30);
    assert.equal(result.monthLevel, month);
    assert.equal(result.weekLevel, week);
    assert.equal(result.forecast, daily * 30);
    assert.equal(report(values, window.until, false).alert, month !== 0);
  }
  const high = days(500);
  assert.equal(assess(high).sustained, true);
  assert.equal(report(high, window.until, false).alert, false);
  assert.equal(report(high, window.until, true).alert, true);
  assert.equal(report(high, "2026-12-27", false).alert, true);
  assert.match(report(high, window.until, false).summary, /Pro 검토/);
});

test("spikes require absolute and relative changes and compare to the correct prior period", () => {
  const values = days(200);
  values[30] = 319;
  assert.equal(assess(values).daySpike, false);
  values[30] = 320;
  assert.equal(assess(values).daySpike, true);
  assert.equal(report(values, window.until, false).alert, true);
  values[23] = 719;
  values[30] = 720;
  assert.equal(assess(values).daySpike, true);
  assert.equal(assess(days(0).fill(119,30)).daySpike, false);
  assert.equal(assess(days(0).fill(120,30)).daySpike, true);
  assert.equal(assess(days(200).fill(251,24)).weekSpike, false);
  assert.equal(assess(days(200).fill(252,24)).weekSpike, true);
  assert.equal(assess(days(400).fill(499,24)).weekSpike, false);
});

test("workflow isolates the secret and fails visibly if it cannot collect metrics", () => {
  const workflow = readFileSync(new URL("../.github/workflows/hobby-usage.yml", import.meta.url), "utf8");
  assert.match(workflow, /github.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /cron: "17 11 \* \* \*"/);
  assert.doesNotMatch(workflow, /pull_request|contents: write|upload-artifact|--token/);
  assert.equal(workflow.match(/secrets\./g)?.length, 1);
  const cmd = ["scripts/hobby-usage.mjs"];
  const missing = spawnSync(process.execPath, cmd, { env: {}, encoding:"utf8" });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /TOKEN missing/);
  const broken = spawnSync(process.execPath, cmd, { env: { PATH:"", VERCEL_USAGE_TOKEN:"never-print-me" }, encoding:"utf8" });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /Usage unverified/);
  assert.doesNotMatch(broken.stderr + broken.stdout, /never-print-me/);
});
