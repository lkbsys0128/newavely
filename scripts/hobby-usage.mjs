import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const team = "newave-hub";
const timeZone = "America/Los_Angeles";
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const normalize = value => String(value ?? "").toLowerCase().replace(/[\s_-]/g, "");
const cpuUnits = new Map([
  ["h", 3600], ["hr", 3600], ["hrs", 3600], ["hour", 3600], ["hours", 3600],
  ["min", 60], ["minutes", 60], ["minute", 60],
  ["s", 1], ["sec", 1], ["second", 1], ["seconds", 1],
  ["ms", 0.001], ["millisecond", 0.001], ["milliseconds", 0.001],
  ["microsecond", 0.000001],
]);

// Shift calendar dates, not instants: Seattle days can be 23 or 25 hours.
function shift(day, delta) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function cpuSeconds(quantity, unit) {
  const multiplier = cpuUnits.get(normalize(unit).replace(/^cpu/, ""));
  if (!multiplier || !Number.isFinite(quantity) || quantity < 0) throw new Error("Invalid CPU measurement");
  return quantity * multiplier;
}

function seconds(services) {
  const cpu = services.filter(row => row.category === "usage" && [row.product, row.name]
    .some(key => /^(?:fluid|fluidcompute|function|functions)?activecpu(?:time)?$/.test(normalize(key))));
  if (!cpu.length || new Set(cpu.map(row => row.product)).size !== 1) throw new Error("CPU metric unavailable");
  return cpu.reduce((total, row) => total + cpuSeconds(row.quantity, row.unit), 0);
}

export function usageWindow(now) {
  const today = dateKey.format(now);
  return { since: shift(today, -31), until: shift(today, -1) };
}

function checkRange({ period }, { since, until }) {
  if (dateKey.format(new Date(period.from)) !== since || dateKey.format(new Date(period.to)) !== shift(until, 1)) {
    throw new Error("Unexpected date range");
  }
}

function hobbyCPU(response) {
  const rows = response.allowances.filter(row => row.product === "active-cpu" && row.metric === "fluid_cpu_duration");
  if (response.plan !== "hobby" || rows.length !== 1) throw new Error("CPU metric unavailable");
  return rows[0];
}

class IncompleteDays extends Error {}

export function dailyCPU(response, window) {
  // A missing bucket or unknown unit must never look like a day with zero usage.
  checkRange(response, window);
  const { since } = window;
  const { breakdown } = response;
  let total, days;
  if (response.plan === "hobby") {
    // Hobby has allowances, not billing cost rows. Ignore the temporary limit multiplier.
    const cpu = hobbyCPU(response);
    total = cpuSeconds(cpu.used, cpu.unit);
    if (breakdown !== "daily" || cpu.periods.length !== 31) throw new IncompleteDays("Incomplete window");
    days = new Map(cpu.periods.map(day => [day.periodKey, cpuSeconds(day.used, cpu.unit)]));
  } else {
    if (breakdown.period !== "daily" || breakdown.data.length !== 31) throw new Error("Incomplete window");
    total = seconds(response.services);
    days = new Map(breakdown.data.map(day => [day.periodKey, seconds(day.services)]));
  }
  const values = Array.from({ length: 31 }, (_, i) => days.get(shift(since, i)));
  if (values.includes(undefined)) throw new IncompleteDays("Incomplete window");
  const sum = values.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(sum) || Math.abs(total - sum) > 0.000001) throw new Error("Inconsistent CPU totals");
  return values;
}

export function assess(days) {
  const sum = count => days.slice(-count).reduce((a, b) => a + b, 0);
  const day = days.at(-1);
  const week = sum(7);
  const month = sum(30);
  const previousWeek = sum(14) - week;
  const previousDay = days.at(-8);
  return evaluateUsage({ day, previousDay, week, previousWeek, month });
}

function evaluateUsage({ day, previousDay, week, previousWeek, month }) {
  const forecast = week * 30 / 7;
  const monthLevel = [7200, 10800, 12960, 14400].filter(limit => month >= limit).length;
  const weekLevel = [2520, 3360].filter(limit => week >= limit).length;
  const daySpike = day >= 720 || (day - previousDay >= 120 && day >= previousDay * 1.5);
  const weekSpike = week - previousWeek >= 360 && week >= previousWeek * 1.25;
  const sustained = week > 3360 && previousWeek > 3360;
  return { day, week, month, previousDay, previousWeek, forecast, monthLevel, weekLevel, daySpike, weekSpike, sustained };
}

export function report(values, until, manual) {
  return compare(assess(values), assess(values.slice(0, -1)), until, manual);
}

function compare(now, before, until, manual) {
  const increased = now.monthLevel > before.monthLevel || now.weekLevel > before.weekLevel
    || (now.daySpike && !before.daySpike) || (now.weekSpike && !before.weekSpike)
    || (now.sustained && !before.sustained);
  const risk = now.monthLevel >= 3 || now.weekLevel === 2 || now.daySpike || now.weekSpike;
  const monday = new Date(until + "T12:00:00Z").getUTCDay() === 0;
  const alert = increased || (risk && (manual || monday));
  // This is a public repository. Emit only broad budget bands, never the billing response.
  const monthly = ["목표 이내", "50% 도달", "75% 도달", "90% 도달", "기본 한도 도달"][now.monthLevel];
  const weekly = ["목표 이내", "목표 초과 주의", "기본 한도 속도 도달"][now.weekLevel];
  const outlook = now.sustained ? "2주 연속 기본 페이스 초과. 정상 이용에서도 지속되면 Pro 검토"
    : now.forecast >= 14400 || now.month >= 14400 ? "기본 한도 위험. 유입·테스트 및 최적화 확인"
    : now.forecast >= 10800 || now.month >= 10800 ? "조건부 유지. 사용 추세 점검" : "현재 추세로 유지 가능";
  const summary = [
    "## Newavely · Hobby CPU",
    "시애틀 " + until + " 종료 기준 · 팀 전체 · 임시 부스트 제외",
    "- 최근 30일: " + monthly,
    "- 최근 7일의 30일 환산: " + weekly,
    "- 전주 대비 또는 절대 급증: " + ([now.daySpike && "일간", now.weekSpike && "주간"].filter(Boolean).join(", ") || "없음"),
    "- CPU 예산 판단: " + outlook,
    "Preview 포함. 실제 운영과 테스트의 비중은 이 통계만으로 판별할 수 없습니다.",
    "[상세 사용량](https://vercel.com/newave-hub/~/usage) · [환경별 확인](https://vercel.com/newave-hub/newavehub/observability/vercel-functions)",
  ].join("\n\n");
  return { alert, summary };
}

// Resolve each midnight independently; the offset can change within the range.
function midnight(day) {
  const instant = new Date(day + "T00:00:00Z");
  const zone = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" });
  const offset = zone.formatToParts(instant).find(part => part.type === "timeZoneName").value.slice(3);
  return new Date(day + "T00:00:00" + offset).toISOString();
}

// Same scalar meter as Vercel CLI's Hobby allowances, without refetching all
// six products and pricing on every range. No metric data is written to disk.
function readCPU(read, since, until) {
  const input = JSON.stringify({
    metric: "fluid_cpu_duration", from: midnight(since), to: midnight(shift(until, 1)),
    format: "scalar", views: { total: { groupBy: [] } },
  });
  const { metric, results } = JSON.parse(read([
    "api", "/v1/usage-metrics/query", "--scope", team, "--input", "-", "--raw",
  ], input));
  if (metric?.slug !== "fluid_cpu_duration" || metric.unit?.kind !== "duration" || results?.format !== "scalar") {
    throw new Error("CPU metric unavailable");
  }
  return cpuSeconds(results.totalValue, metric.unit.name);
}

// If the provider's buckets don't map to Seattle dates, request each exact range.
// Never round a partial day, synthesize missing usage, or reuse the affected buckets.
function exactUsage(read, end) {
  function total(length, offset = 0) {
    const until = shift(end, -offset);
    return readCPU(read, shift(until, 1 - length), until);
  }
  const month = total(30), week = total(7), day = total(1);
  const previousWeek = total(7, 7), previousDay = total(1, 7);
  if (day > week || previousDay > previousWeek || week + previousWeek > month + 0.000001) {
    throw new Error("Inconsistent CPU totals");
  }
  return evaluateUsage({ day, previousDay, week, previousWeek, month });
}

export function monitor(now, read, manual = false) {
  const window = usageWindow(now);
  const data = JSON.parse(read(["billing", "usage", "--scope", team, "--since", window.since, "--until", window.until,
    "--breakdown", "daily", "--json"]));
  try {
    return report(dailyCPU(data, window), window.until, manual);
  } catch (error) {
    if (!(error instanceof IncompleteDays) || data.plan !== "hobby") throw error;
    const current = exactUsage(read, window.until);
    const previous = exactUsage(read, shift(window.until, -1));
    const result = compare(current, previous, window.until, manual);
    result.summary += "\n\n일별 구간 불일치로 시애틀 날짜별 기간 합계를 직접 조회했습니다.";
    return result;
  }
}

function main() {
  if (!process.env.VERCEL_USAGE_TOKEN?.trim()) {
    console.error("::error::VERCEL_USAGE_TOKEN missing. No usage measured.");
    process.exitCode = 1;
    return;
  }
  try {
    const result = monitor(new Date(), (args, input) => execFileSync("vercel", args, {
      input, encoding: "utf8", timeout: 60000, maxBuffer: 8 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, CI: "1", VERCEL_TELEMETRY_DISABLED: "1",
        VERCEL_TOKEN: process.env.VERCEL_USAGE_TOKEN },
    }), process.env.GITHUB_EVENT_NAME === "workflow_dispatch");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.summary + "\n");
    else console.log(result.summary);
    if (result.alert) {
      console.error("::error::Hobby CPU budget alert. Check the summary and Vercel Usage.");
      process.exitCode = 2;
    }
  } catch (error) {
    // Never emit raw CLI errors: they may contain account or billing details.
    const known = ["Incomplete window", "Unexpected date range", "CPU metric unavailable", "Invalid CPU measurement", "Inconsistent CPU totals"];
    const reason = known.includes(error.message) ? error.message
      : error.code === "ETIMEDOUT" ? "CLI timed out"
      : /429|rate.limit/i.test(String(error.stderr)) ? "API rate limit"
      : /unauthorized|forbidden|invalid token/i.test(String(error.stderr)) ? "Token access denied"
      : error instanceof SyntaxError ? "Invalid JSON"
      : error.status != null || error.code ? "CLI request failed" : "Unexpected response format";
    console.error("::error::Usage unverified. " + reason + ". No usage assumed.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
