import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { migrateLab } from "./role-lab-migrations.mjs";

const repo = "lkbsys0128/newavely";
export const lab = "feature/role-lab-and-touch-consistency";
const message = sha => `Sync role lab from main ${sha}`;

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
    const status = statuses.find(s => s.context === "Vercel" && s.creator?.login === "vercel[bot]"
      && s.target_url?.startsWith("https://vercel.com/newave-hub/newavehub/"));
    if (status?.state === "success") return;
    if (status && status.state !== "pending") throw new Error(`Vercel failed for ${sha}`);
    await sleep(10000);
  }
  throw new Error(`No successful Vercel deployment for ${sha} within six minutes`);
}

export async function syncRoleLab(sha, api = github, sleep = delay, migrate = migrateLab) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid validated SHA");
  const head = async branch => (await api(`git/ref/heads/${branch}`)).object.sha;
  if (await head("main") !== sha) return "Superseded main commit";
  await waitForDeployment(sha, api, sleep);

  const previous = await head(lab);
  const tip = await api(`git/commits/${previous}`);
  const source = tip.parents[1]?.sha;
  if (tip.parents.length !== 2 || tip.message.trim() !== message(source) ||
      tip.tree.sha !== (await api(`git/commits/${source}`)).tree.sha) {
    throw new Error("Unexpected role-lab changes; review the branch before syncing");
  }

  let preview = previous;
  if (source !== sha) {
    const diff = await api(`compare/${source}...${sha}?per_page=1`);
    if (diff.status !== "ahead") throw new Error("Main history diverged from the role lab");
    if (diff.files?.some(file => file.filename === "db/schema.sql") &&
        !diff.files.some(file => file.status === "added" && /^db\/\d{3}_\w+\.sql$/.test(file.filename))) {
      throw new Error("Schema changed without a numbered migration; review before role lab sync");
    }
    const main = await api(`git/commits/${sha}`);
    if (await head("main") !== sha) return "Superseded main commit";
    await migrate();
    if (await head("main") !== sha) return "Superseded main commit";

    // Keep both histories and a distinct deployment SHA, but exactly the validated file tree.
    const commit = await api("git/commits", "POST", {
      message: message(sha), tree: main.tree.sha, parents: [previous, sha],
    });
    preview = commit.sha;
    await api(`git/refs/heads/${lab}`, "PATCH", { sha: preview, force: false });
  }
  await waitForDeployment(preview, api, sleep);
  if (await head(lab) !== preview) throw new Error("Role lab moved during deployment");
  return `Role lab ${preview} deployed from main ${sha}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_EVENT_NAME !== "workflow_run" ||
      process.env.GITHUB_REF !== "refs/heads/main" || !process.env.GH_TOKEN) {
    throw new Error("Use the trusted main validation workflow");
  }
  console.log(await syncRoleLab(process.env.VALIDATED_SHA));
}
