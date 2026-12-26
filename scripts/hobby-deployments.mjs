import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const day = 86_400_000;
const thresholds = [0, 70, 85, 95, 100];

function integer(value) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number < 0) throw new Error("Invalid measurement");
  return number;
}

// The list API reports creations, not Vercel's internal rate-limit counter.
// Count every team project, target and state once; do not persist response data.
export async function countDeployments(now, token, request = fetch) {
  if (!token?.trim()) throw new Error("Missing token");
  const since = now - day;
  const ids = new Set();
  let until = now;
  for (let page = 0; page < 10; page++) {
    const url = new URL("https://api.vercel.com/v7/deployments");
    url.search = new URLSearchParams({ slug: "newave-hub", since: String(since), until: String(until), limit: "100" });
    const response = await request(url, {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Deployment list unavailable");
    const { deployments, pagination } = await response.json();
    if (!Array.isArray(deployments) || integer(pagination?.count) !== deployments.length) {
      throw new Error("Incomplete list");
    }
    for (const row of deployments) {
      const created = integer(row.created ?? row.createdAt);
      if (!row.uid?.trim() || created < since || created > until) throw new Error("Unexpected deployment");
      if (created > since) ids.add(row.uid);
    }
    if (pagination.next == null) return ids.size;
    const next = integer(pagination.next);
    if (!deployments.length || next >= until) throw new Error("Invalid cursor");
    if (next <= since) return ids.size;
    until = next;
  }
  throw new Error("Incomplete pagination");
}

export async function assessDeployments(now, token, previous, request) {
  let count;
  try {
    count = await countDeployments(now, token, request);
  } catch {
    // Do not expose upstream errors, credentials or deployment metadata in public logs.
    return { band: "unknown", code: previous === "unknown" ? 0 : 1,
      message: "배포 횟수 미확인. 토큰 유효 기간과 팀 접근 권한, Vercel API 상태를 확인하세요." };
  }
  const band = thresholds.findLast(value => count >= value);
  const prior = thresholds.find(value => String(value) === previous);
  const range = band === 100 ? "100회 이상" : band + "–" + (thresholds[thresholds.indexOf(band) + 1] - 1) + "회";
  const message = "팀 전체 최근 24시간 배포 기록 " + range + " (Hobby 기준 100회). "
    + (band >= 95 ? "불필요한 배포와 재시도를 보류하세요."
      : band ? "변경을 모아서 배포하세요." : "주의 기준 미만입니다.");
  return { band: String(band), code: band > (prior ?? 0) ? 2 : 0, message };
}

async function main(env) {
  const now = Date.now();
  const path = env.RUNNER_TEMP && join(env.RUNNER_TEMP, "hobby-deployment-band");
  const previous = path && existsSync(path) ? readFileSync(path, "utf8").trim() : undefined;
  const result = await assessDeployments(now, env.VERCEL_USAGE_TOKEN, previous);
  const time = new Date(now).toLocaleString("ko-KR", { timeZone: "America/Los_Angeles" });
  const summary = "### Hobby 배포 점검 · 시애틀 " + time + "\n\n" + result.message
    + "\n\n운영·Preview·역할 체험 포함. 배포 목록 기반 추정이며 실제 차단 여부나 잔여량이 아닙니다. "
    + "[Vercel 한도](https://vercel.com/docs/limits)\n";
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
  else console.log(summary);
  if (result.code) console.error("::error::" + result.message);
  else if (result.band === "unknown") console.warn("::warning::" + result.message);
  if (path && result.band !== previous && env.GITHUB_OUTPUT) {
    writeFileSync(path, result.band);
    appendFileSync(env.GITHUB_OUTPUT, "changed=true\n");
  }
  process.exitCode = result.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.env);
