import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lab, syncRoleLab } from "../scripts/sync-role-lab.mjs";

const sha = "a".repeat(40), old = "b".repeat(40), tip = "c".repeat(40), next = "d".repeat(40);
const success = { context: "Vercel", creator: { login: "vercel[bot]" },
  target_url: "https://vercel.com/newave-hub/newavehub/example", state: "success" };

function fixture({ current = old, heads = [sha], drift = false, status = "ahead", files = [],
  production = [success], preview = [success], race = false } = {}) {
  const writes = [];
  let branch = tip;
  const api = async (path, method = "GET", data) => {
    if (method !== "GET") writes.push({ path, method, data });
    if (path === "git/ref/heads/main") return { object: { sha: heads.shift() ?? sha } };
    if (path === "git/ref/heads/" + lab) return { object: { sha: branch } };
    if (path === "commits/" + sha + "/statuses") return production;
    if (path === "commits/" + branch + "/statuses") return preview;
    if (path === "git/commits/" + tip) return {
      parents: [{ sha: "first" }, { sha: current }], message: "Sync role lab from main " + current,
      tree: { sha: drift ? "custom" : current + "-tree" },
    };
    if (path === "git/commits/" + current || path === "git/commits/" + sha)
      return { tree: { sha: path.slice(-40) + "-tree" } };
    if (path === "compare/" + current + "..." + sha + "?per_page=1") return { status, files };
    if (path === "git/commits" && method === "POST") return { sha: next };
    if (path === "git/refs/heads/" + lab && method === "PATCH") {
      if (race) throw new Error("HTTP 422");
      branch = data.sha;
      return;
    }
    assert.fail("Unexpected API call: " + path);
  };
  return { writes, run: (migrate = () => {}) => syncRoleLab(sha, api, async () => {}, migrate) };
}

test("sync only follows validated main and uses just the isolated database secret", () => {
  const yaml = readFileSync(new URL("../.github/workflows/sync-role-lab.yml", import.meta.url), "utf8");
  assert.match(yaml, /workflow_run:\s+workflows: \[Validate\]\s+types: \[completed\]\s+branches: \[main\]/);
  for (const condition of ["head_repository.full_name == github.repository", "event == 'push'",
    "head_branch == 'main'", "conclusion == 'success'", "path == '.github\/workflows\/validate.yml'"]) {
    assert.ok(yaml.includes("github.event.workflow_run." + condition));
  }
  assert.match(yaml, /actions\/checkout@[a-f0-9]{40}/);
  assert.match(yaml, /persist-credentials: false/);
  assert.match(yaml, /ref: \$\{\{ github.event.workflow_run.head_sha \}\}/);
  assert.deepEqual(yaml.match(/secrets\.\w+/g), ["secrets.ROLE_LAB_DB_URL"]);
  assert.doesNotMatch(yaml, /SUPABASE_DB_URL|pull_request|download-artifact|npm |write-all/);
});

test("migrations gate the Preview push, not stale builds or retries of deployed code", async () => {
  const schemaOnly = fixture({ files: [{ filename: "db/schema.sql" }] });
  await assert.rejects(schemaOnly.run(), /without a numbered migration/);
  assert.deepEqual(schemaOnly.writes, []);
  const failed = fixture();
  await assert.rejects(failed.run(() => { throw new Error("rollback"); }), /rollback/);
  assert.deepEqual(failed.writes, []);
  for (const options of [{ current: sha }, { heads: [old] }, { heads: [sha, old] }]) {
    await fixture(options).run(() => assert.fail("unexpected migration"));
  }
  const superseded = fixture({ heads: [sha, sha, old] });
  let calls = 0;
  await superseded.run(() => { calls++; });
  assert.equal(calls, 1);
  assert.deepEqual(superseded.writes, []);
});

test("role lab receives exactly the validated tree without rewriting history", async () => {
  const { run, writes } = fixture();
  assert.ok((await run()).includes(next));
  assert.deepEqual(writes, [
    { path: "git/commits", method: "POST", data: {
      message: "Sync role lab from main " + sha, tree: sha + "-tree", parents: [tip, sha],
    } },
    { path: "git/refs/heads/feature/role-lab-and-touch-consistency", method: "PATCH", data: { sha: next, force: false } },
  ]);
});

test("retries do not create duplicate commits, stale builds do not roll back the preview", async () => {
  for (const options of [{ current: sha }, { heads: [old] }, { heads: [sha, old] }]) {
    const { run, writes } = fixture(options);
    await run();
    assert.deepEqual(writes, []);
  }
});

test("role sync stops on drift, unrelated status, divergent history or failed production", async () => {
  for (const options of [{ drift: true }, { status: "diverged" },
    { production: [{...success, state:"failure"}] }, { production: [{...success, creator:{login:"other"}}] }]) {
    const { run, writes } = fixture(options);
    await assert.rejects(run(), /Unexpected role-lab|diverged|Vercel/);
    assert.deepEqual(writes, []);
  }
  await assert.rejects(syncRoleLab("main"), /Invalid/);
});

test("role sync reports a rejected branch update or unsuccessful preview even on retry", async () => {
  await assert.rejects(fixture({ race: true }).run(), /422/);
  await assert.rejects(fixture({ preview: [{...success, state:"error"}] }).run(), /Vercel failed/);
  await assert.rejects(fixture({ current: sha, preview: [] }).run(), /No successful/);
});
