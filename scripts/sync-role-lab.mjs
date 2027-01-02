import { setTimeout as delay } from "node:timers/promises";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { approvalKey, connectionEnv, migrateLab, migrationPlan, migrationsFromDisk } from "./role-lab-migrations.mjs";
import { checkedFeatures, labBranch, mirrorMessage } from "../src/lib/release-features.mjs";

const repo = "lkbsys0128/newavely";
export const lab = labBranch;

export async function productionFeatures(sha, request = fetch, sleep = delay) {
  // No GitHub or database credentials on this request. Allow for alias propagation.
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await sleep(5000);
    const response = await request("https://newavely.com/api/release-features", {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!response?.ok) continue;
    const body = await response.json().catch(() => null);
    if (body?.revision === sha) return checkedFeatures(body.features);
  }
  throw new Error("Production feature snapshot did not match validated main");
}

export function checkLabPolicy(features, env = process.env, run = spawnSync) {
  if (!features.memberExperience) return;
  const result = run("psql", ["-X", "-w", "-At", "-v", "ON_ERROR_STOP=1", "-c",
    "select enabled from app_private.space_policy where singleton"], {
    input: "", env: connectionEnv(env.ROLE_LAB_DB_URL), encoding: "utf8", timeout: 30000,
  });
  if (result.status !== 0 || result.stdout.trim() !== "t") {
    throw new Error("Member experience requires an enabled test DB policy; review migration 075");
  }
}

async function github(path, method = "GET", data) {
  const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    method,
    redirect: "error",
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${method} ${path} failed (${response.status})`);
  return response.json();
}

async function waitForDeployment(sha, api, sleep) {
  for (let attempt = 0; attempt < 36; attempt++) {
    const statuses = await api(`commits/${sha}/statuses`);
    const status = statuses.find(s => (s.context === "Vercel" || s.context === "Vercel \u2013 newavehub")
      && s.creator?.login === "vercel[bot]"
      && s.target_url?.startsWith("https://vercel.com/newave-hub/newavehub/"));
    if (status?.state === "success") return;
    if (status && status.state !== "pending") throw new Error(`Vercel failed for ${sha}`);
    await sleep(10000);
  }
  throw new Error(`No successful Vercel deployment for ${sha} within six minutes`);
}

export async function syncRoleLab(sha, api = github, sleep = delay, migrate = migrateLab,
  readFeatures = productionFeatures, verifyPolicy = checkLabPolicy, onVerified) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid validated SHA");
  const head = async branch => (await api(`git/ref/heads/${branch}`)).object.sha;
  if (await head("main") !== sha) return "Superseded main commit";
  await waitForDeployment(sha, api, sleep);

  const previous = await head(lab);
  const tip = await api(`git/commits/${previous}`);
  const source = tip.parents[1]?.sha;
  // Accept the pre-snapshot mirror during rollout. Older releases may have fewer flags.
  const marker = "Sync role lab from main " + source;
  const suffix = tip.message.trim().slice(marker.length);
  if (tip.parents.length !== 2 || !tip.message.trim().startsWith(marker) ||
      (suffix && !/^ flags=[a-zA-Z]\w*:[01](?:,[a-zA-Z]\w*:[01])*$/.test(suffix)) ||
      tip.tree.sha !== (await api(`git/commits/${source}`)).tree.sha) {
    throw new Error("Unexpected role-lab changes; review the branch before syncing");
  }

  const features = await readFeatures(sha);
  const message = mirrorMessage(sha, features);
  let preview = previous;
  let changes;
  if (source !== sha) {
    const diff = await api(`compare/${source}...${sha}?per_page=1`);
    changes = diff.files;
    if (diff.status !== "ahead") throw new Error("Main history diverged from the role lab");
    if (diff.files?.some(file => file.filename === "db/schema.sql") &&
        !diff.files.some(file => file.status === "added" && /^db\/\d{3}_\w+\.sql$/.test(file.filename))) {
      throw new Error("Schema changed without a numbered migration; review before role lab sync");
    }
    const main = await api(`git/commits/${sha}`);
    if (await head("main") !== sha) return "Superseded main commit";
    await migrate();
    if (await head("main") !== sha) return "Superseded main commit";
    verifyPolicy(features);

    // Keep both histories and a distinct deployment SHA, but exactly the validated file tree.
    const commit = await api("git/commits", "POST", {
      message, tree: main.tree.sha, parents: [previous, sha],
    });
    preview = commit.sha;
    await api(`git/refs/heads/${lab}`, "PATCH", { sha: preview, force: false });
  }
  await waitForDeployment(preview, api, sleep);
  if (await head("main") !== sha) return "Superseded main commit";
  if (await head(lab) !== preview) throw new Error("Role lab moved during deployment");
  const deployed = await api(`git/commits/${preview}`);
  if (deployed.message.trim() !== message || mirrorMessage(sha, await readFeatures(sha)) !== message) {
    throw new Error("Deployed feature snapshot mismatch");
  }
  verifyPolicy(features);
  if (onVerified) {
    // Recover the workflow-change probe on retry. SQL cleanup is independent of this diff.
    if (source === sha) {
      const parent = await api("git/commits/" + tip.parents[0].sha);
      const from = parent.parents[1]?.sha;
      if (/^[a-f0-9]{40}$/.test(from)) {
        const diff = await api(`compare/${from}...${sha}?per_page=1`);
        if (diff.status === "ahead") changes = diff.files;
      }
    }
    await onVerified(changes ?? []);
  }
  return `Role lab ${preview} deployed from main ${sha}`;
}

export function verifiedApprovals(env = process.env, run = spawnSync) {
  // A failed Preview may already have advanced the mirror and committed its SQL.
  // Match manual approvals against the entire verified checkout, never auto-approvals.
  const plan = migrationPlan(migrationsFromDisk(), env.ROLE_LAB_SQL_APPROVALS);
  const candidates = plan.filter(m => m.approved);
  if (!candidates.length) return [];
  // Recheck the committed ledger even on retries, which skip migrateLab.
  const result = run("psql", ["-X", "-w", "-At", "-v", "ON_ERROR_STOP=1", "-c",
    "select version || ':' || filename || ':' || sha256 from role_lab_sync.applied where version > 74"], {
    encoding: "utf8", env: connectionEnv(env.ROLE_LAB_DB_URL), timeout: 30000,
  });
  const applied = new Set(result.stdout?.split(/\r?\n/));
  if (result.status !== 0 || candidates.some(m => !applied.has(m.version + ":" + approvalKey(m)))) {
    throw new Error("Cannot confirm applied role lab approvals; keeping temporary approvals");
  }
  return candidates.map(approvalKey);
}

export function verificationOutputs(files, env = process.env, verify = verifiedApprovals) {
  const outputs = [];
  // Exercise the installation on changes to this workflow even without outstanding approvals.
  if (files.some(file => file.filename === ".github/workflows/sync-role-lab.yml"))
    outputs.push("check_app=true");
  if (env.ROLE_LAB_SQL_APPROVALS?.trim()) {
    const keys = verify(env);
    if (keys.length) outputs.push("cleanup=" + keys.join(" "));
  }
  return outputs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
      process.env.VALIDATED_SHA !== process.env.GITHUB_SHA ||
      process.env.GITHUB_REF !== "refs/heads/main" || !process.env.GH_TOKEN) {
    throw new Error("Use the trusted main validation workflow");
  }
  const publish = files => {
    const outputs = verificationOutputs(files);
    if (outputs.length) appendFileSync(process.env.GITHUB_OUTPUT, outputs.join("\n") + "\n");
  };
  console.log(await syncRoleLab(process.env.VALIDATED_SHA, github, delay, migrateLab, productionFeatures, checkLabPolicy, publish));
}
