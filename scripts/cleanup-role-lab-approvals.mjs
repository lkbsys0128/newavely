import { pathToFileURL } from "node:url";

const repo = "lkbsys0128/newavely";
const name = "ROLE_LAB_SQL_APPROVALS";
const endpoint = "https://api.github.com/repos/" + repo + "/actions/variables/" + name;
const key = /^\d{3}_[a-z0-9_]+\.sql:[a-f0-9]{64}$/;
const tokens = value => value.split(/\s+/).filter(Boolean);

export async function retireApprovals(verified, token, request = fetch, warn = console.warn) {
  const remove = new Set(tokens(verified));
  if (!remove.size) return 0;
  if ([...remove].some(item => !key.test(item))) throw new Error("Invalid verified approval");
  if (!token) {
    warn("::warning::ROLE_LAB_VARIABLES_TOKEN missing. Keep sync enabled; remove verified approvals manually.");
    return 0;
  }

  async function call(value) {
    const method = value === undefined ? "GET" : "PATCH";
    const response = await request(endpoint, {
      method, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json",
        "Content-Type": "application/json" },
      body: method === "PATCH" ? JSON.stringify({ name, value }) : undefined,
    });
    if (!response.ok) throw new Error("Approval " + method + " failed: " + response.status);
    if (method === "PATCH") return;
    const data = await response.json();
    if (data.name !== name || typeof data.value !== "string" || !data.updated_at)
      throw new Error("Unexpected repository variable response");
    return data;
  }

  // Never write the workflow-start snapshot. Preserve even unknown entries added since then.
  const initial = await call();
  const original = tokens(initial.value);
  const remaining = original.filter(item => !remove.has(item));
  if (remaining.length === original.length) return 0;
  // Variables PATCH has no compare-and-swap. Abort on observed concurrent changes;
  // never retry a write or restore a stale snapshot after an ambiguous result.
  const latest = await call();
  if (initial.value !== latest.value || initial.updated_at !== latest.updated_at)
    throw new Error("SQL approvals changed during cleanup; no update sent");
  const value = remaining.join(" ") || " ";
  await call(value);
  if ((await call()).value !== value)
    throw new Error("SQL approval verification failed; check the current variable before retrying");
  return original.length - remaining.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  if (env.GITHUB_REPOSITORY !== repo || env.GITHUB_EVENT_NAME !== "workflow_run" ||
      env.GITHUB_REF !== "refs/heads/main") throw new Error("Use the trusted main sync workflow");
  try {
    const count = await retireApprovals(env.VERIFIED_APPROVALS ?? "", env.ROLE_LAB_VARIABLES_TOKEN);
    console.log("Temporary SQL approval entries removed: " + count);
  } catch {
    console.error("::error::Role Preview verified, but approval cleanup could not be confirmed. Check the variable and token before retrying.");
    process.exitCode = 1;
  }
}
