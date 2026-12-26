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
  const result = monitor(now, () => JSON.stringify(data), true);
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

test("unaligned Hobby buckets fall back to verified Seattle totals, never zero-fill", () => {
  const values = days(280);
  values[30] = 770;
  const calls = [];
  function read(args, input, corrupt = () => {}) {
    if (args.includes("--breakdown")) return JSON.stringify({
      plan: "hobby", period: billing().period, breakdown: "daily",
      allowances: [{ product: "active-cpu", metric: "fluid_cpu_duration", unit: "hours", used: 3, periods: Array(32).fill({ used: 0 }) }],
    });
    assert.deepEqual(args, ["api", "/v1/usage-metrics/query", "--scope", "newave-hub", "--input", "-", "--raw"]);
    const { from, to, metric, format } = JSON.parse(input);
    assert.equal(metric, "fluid_cpu_duration");
    assert.equal(format, "scalar");
    calls.push([from, to]);
    const index = key => (Date.parse(key) - Date.parse(billing().period.from)) / 86400000;
    const totalValue = values.slice(index(from), index(to)).reduce((a,b) => a + b, 0) * 1000;
    const response = { metric: { slug: metric, unit: { kind: "duration", name: "millisecond" } }, results: { format, totalValue } };
    corrupt(response);
    return JSON.stringify(response);
  }
  const result = monitor(now, read);
  assert.equal(calls.length, 10);
  assert.deepEqual(calls[0], ["2026-11-26T08:00:00.000Z", "2026-12-26T08:00:00.000Z"]);
  assert.deepEqual(calls.at(-1), ["2026-12-17T08:00:00.000Z", "2026-12-18T08:00:00.000Z"]);
  assert.ok(result.alert);
  assert.ok(result.summary.startsWith(report(values, window.until, false).summary));
  const corrupt = change => () => monitor(now, (args, input) => read(args, input, change));
  assert.throws(corrupt(d => d.metric.slug = "fluid_duration"), /CPU metric unavailable/);
  assert.throws(corrupt(d => d.results.totalValue = null), /Invalid CPU/);
  assert.throws(corrupt(d => d.results.totalValue = 1000), /Inconsistent CPU/);
  assert.throws(corrupt(() => { throw new Error("403"); }), /403/);
});

test("CPU-only queries use the correct 23 and 25 hour Seattle day at DST changes", () => {
  for (const [date, hours] of [["2026-03-09", 23], ["2026-11-02", 25]]) {
    const times = [];
    const run = new Date(date + "T12:00:00Z");
    monitor(run, (args, input) => {
      if (!input) return JSON.stringify({
        period: { from: usageWindow(run).since + "T12:00Z", to: run }, plan: "hobby", breakdown: "daily",
        allowances: [{ product: "active-cpu", metric: "fluid_cpu_duration", unit: "hours", used: 1, periods: [] }],
      });
      const { from, to } = JSON.parse(input);
      times.push((Date.parse(to) - Date.parse(from)) / 3600000);
      return JSON.stringify({ metric: { slug: "fluid_cpu_duration", unit: { kind: "duration", name: "microsecond" } },
        results: { format: "scalar", totalValue: times.at(-1) * 1000000 } });
    });
    assert.equal(times[2], hours);
    assert.equal(times[7], 24);
  }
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
