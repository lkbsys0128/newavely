import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkLabPolicy, lab, productionFeatures, syncRoleLab } from "../scripts/sync-role-lab.mjs";
import { mirrorMessage, releaseFeatures } from "../src/lib/release-features.mjs";

const flags = { memberExperience: true };

const sha = "a".repeat(40), old = "b".repeat(40), tip = "c".repeat(40), next = "d".repeat(40);
const success = { context: "Vercel", creator: { login: "vercel[bot]" },
  target_url: "https://vercel.com/newave-hub/newavehub/example", state: "success" };

function fixture({ current = old, heads = [sha], drift = false, status = "ahead", files = [],
  production = [success], preview = [success], race = false,
  message = current === sha ? mirrorMessage(sha, flags) : "Sync role lab from main " + current } = {}) {
  const writes = [];
  let branch = tip;
  let deployed;
  const api = async (path, method = "GET", data) => {
    if (method !== "GET") writes.push({ path, method, data });
    if (path === "git/ref/heads/main") return { object: { sha: heads.shift() ?? sha } };
    if (path === "git/ref/heads/" + lab) return { object: { sha: branch } };
    if (path === "commits/" + sha + "/statuses") return production;
    if (path === "commits/" + branch + "/statuses") return preview;
    if (path === "git/commits/first") return { parents: [{ sha: "earlier" }, { sha: old }] };
    if (current === sha && path === "compare/" + old + "..." + sha + "?per_page=1") return { status, files };
    if (path === "git/commits/" + tip) return {
      parents: [{ sha: "first" }, { sha: current }], message,
      tree: { sha: drift ? "custom" : current + "-tree" },
    };
    if (path === "git/commits/" + current || path === "git/commits/" + sha)
      return { tree: { sha: path.slice(-40) + "-tree" } };
    if (path === "compare/" + current + "..." + sha + "?per_page=1") return { status, files };
    if (path === "git/commits/" + next) return deployed;
    if (path === "git/commits" && method === "POST") {
      deployed = data;
      return { sha: next };
    }
    if (path === "git/refs/heads/" + lab && method === "PATCH") {
      if (race) throw new Error("HTTP 422");
      branch = data.sha;
      return;
    }
    assert.fail("Unexpected API call: " + path);
  };
  return { writes, run: (migrate = () => {}, read = async () => flags, check = () => {}, verified) =>
    syncRoleLab(sha, api, async () => {}, migrate, read, check, verified) };
}

test("sync only follows validated main and isolates variable cleanup credentials", () => {
  const yaml = readFileSync(new URL("../.github/workflows/sync-role-lab.yml", import.meta.url), "utf8");
  assert.match(yaml, /on:\s+workflow_dispatch:/);
  for (const script of ["sync-role-lab", "cleanup-role-lab-approvals"]) {
    const source = readFileSync(new URL(`../scripts/${script}.mjs`, import.meta.url), "utf8");
    assert.match(source, /GITHUB_EVENT_NAME !== "workflow_dispatch"/);
    assert.match(source, /GITHUB_REPOSITORY !== repo/);
    assert.match(source, /GITHUB_REF !== "refs\/heads\/main"/);
  }
  assert.match(yaml, /VALIDATED_SHA: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(yaml, /workflow_run:|schedule:|push:|pull_request:/);
  const [gate, reviewAndSync] = yaml.split("\n  review:\n");
  for (const condition of ["github.repository == 'lkbsys0128/newavely'",
    "github.event_name == 'workflow_dispatch'", "github.ref == 'refs/heads/main'"]) {
    assert.ok(gate.includes(condition));
  }
  assert.match(gate, /actions: read/);
  assert.match(gate, /git\/ref\/heads\/main/);
  assert.match(gate, /actions\/workflows\/validate.yml\/runs/);
  for (const condition of ['.head_repository.full_name', '.head_sha', '.head_branch == "main"',
    '.event == "push"', '.path == ".github/workflows/validate.yml"', '.status == "completed"', '.conclusion == "success"']) {
    assert.ok(gate.includes(condition));
  }
  assert.doesNotMatch(gate, /secrets\.|contents: write/);
  assert.match(reviewAndSync, /needs: gate/);
  assert.match(yaml, /actions\/checkout@[a-f0-9]{40}/);
  assert.match(yaml, /persist-credentials: false/);
  assert.match(yaml, /ref: \$\{\{ github.sha \}\}/);
  const [publish, app] = yaml.split("- name: Mint role lab installation token");
  const [mint, rest] = app.split("- name: Check role lab token repository scope");
  const [scope, cleanup] = rest.split("- name: Retire verified temporary SQL approvals");
  assert.deepEqual(publish.match(/secrets\.\w+/g), ["secrets.ROLE_LAB_DB_URL"]);
  assert.match(publish, /id: publish/);
  assert.doesNotMatch(yaml, /ROLE_LAB_VARIABLES_TOKEN|skip-token-revoke: true|id-token: write/);
  assert.deepEqual(app.match(/secrets\.\w+/g), ["secrets.ROLE_LAB_APP_PRIVATE_KEY"]);
  assert.ok(mint.includes("if: success() && (steps.publish.outputs.cleanup != '' || steps.publish.outputs.check_app == 'true')"));
  assert.match(mint, /actions\/create-github-app-token@[0-9a-f]{40}\b/);
  assert.match(mint, /private-key: \$\{\{ secrets\.ROLE_LAB_APP_PRIVATE_KEY \}\}/);
  assert.match(mint, /owner: lkbsys0128\s+repositories: newavely\s+skip-token-revoke: false/);
  assert.match(scope, /total_count == 1.*lkbsys0128\/newavely/);
  assert.ok(cleanup.includes("if: success() && steps.publish.outputs.cleanup != '' && steps.lab_app.outcome == 'success'"));
  assert.match(cleanup, /ROLE_LAB_APP_TOKEN: \$\{\{ steps\.lab_app\.outputs\.token \}\}/);
  assert.doesNotMatch(cleanup, /GH_TOKEN|ROLE_LAB_DB_URL|ROLE_LAB_SQL_APPROVALS/);
  assert.match(cleanup, /run: node scripts\/cleanup-role-lab-approvals\.mjs/);
  assert.doesNotMatch(yaml, /SUPABASE_DB_URL|pull_request|download-artifact|write-all/);
  const [review, sync] = reviewAndSync.split("\n  sync:\n");
  assert.doesNotMatch(review, /secrets\.|GH_TOKEN|contents: write/);
  assert.match(review, /npm ci --ignore-scripts --no-audit/);
  assert.match(review, /run: node scripts\/role-lab-review.mjs/);
  assert.match(sync, /needs: review/);
  assert.match(sync, /ROLE_LAB_AUTO_APPROVALS: \$\{\{ needs.review.outputs.approved \}\}/);
  assert.doesNotMatch(sync, /npm |role-lab-review\.mjs/);
  for (const job of [review, sync]) assert.ok(job.includes("ref: ${{ github.sha }}"));
  const validate = readFileSync(new URL("../.github/workflows/validate.yml", import.meta.url), "utf8");
  assert.match(validate, /MIGRATION_PR_BASE: \$\{\{ steps\.merge_base\.outputs\.base \}\}/);
  assert.match(validate, /run: node scripts\/production-migration-review.mjs/);
  assert.doesNotMatch(validate, /ROLE_LAB_SQL_APPROVALS|role-lab-review\.mjs|ROLE_LAB_DB_URL/);
});

test("only a verified mirror exposes the matching transition, including deployment retries", async () => {
  const files = [{ status: "added", filename: "db/106_example.sql" }];
  const verified = [];
  const run = (opts, migrate, check) =>
    fixture({ files, ...opts }).run(migrate, undefined, check, changes => verified.push(changes));
  await run({ heads: [old] });
  await run({ heads: [sha, sha, sha, old] });
  await assert.rejects(run({}, () => { throw new Error("rollback"); }), /rollback/);
  await assert.rejects(run({ preview: [{ ...success, state: "failure" }] }), /Vercel/);
  await assert.rejects(run({ current: sha }, undefined, () => { throw new Error("policy"); }), /policy/);
  assert.deepEqual(verified, []);
  await run({});
  await run({ current: sha }, () => assert.fail("do not reapply"));
  assert.deepEqual(verified, [files, files]);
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
      message: mirrorMessage(sha, flags), tree: sha + "-tree", parents: [tip, sha],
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

test("role sync recognizes project-scoped Vercel statuses without trusting sibling projects", async () => {
  const app = { ...success, context: "Vercel \u2013 newavehub" };
  const sibling = { ...success, context: "Vercel \u2013 ministry-login-kind",
    target_url: "https://vercel.com/newave-hub/ministry-login-kind/example" };
  const { run, writes } = fixture({
    production: [sibling, app, { ...app, state: "pending" }],
    preview: [sibling, app],
  });
  await run();
  assert.equal(writes.length, 2);

  const blocked = fixture({ production: [sibling, { ...app, state: "failure" }, success] });
  await assert.rejects(blocked.run(), /Vercel failed/);
  assert.deepEqual(blocked.writes, []);

  await assert.rejects(fixture({ production: [
    sibling,
    { ...app, target_url: sibling.target_url },
    { ...app, creator: { login: "someone-else" } },
  ] }).run(), /No successful/);
});

const labEnv = {
  VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: lab, ROLE_LAB_ENABLED: "true",
  ROLE_LAB_PROJECT_REF: "xghrctxjtjnnhnpqvzav", NEXT_PUBLIC_SUPABASE_URL: "https://xghrctxjtjnnhnpqvzav.supabase.co",
  VERCEL_GIT_COMMIT_MESSAGE: mirrorMessage(sha, flags),
};

test("only the public feature is carried to the isolated branch in either direction", async () => {
  for (const enabled of [false, true]) {
    const features = releaseFeatures({
      MEMBER_EXPERIENCE_ENABLED: String(enabled), GOOGLE_PRIVATE_KEY: "private",
      BULLETIN_AI_ENABLED: "true", SUPABASE_SERVICE_ROLE_KEY: "private",
    });
    assert.deepEqual(features, { memberExperience: enabled });
    const { run, writes } = fixture({ message: mirrorMessage(old, flags) });
    await run(undefined, async () => features);
    assert.equal(writes[0].data.message, "Sync role lab from main " + sha + " flags=memberExperience:" + Number(enabled));
    assert.deepEqual(releaseFeatures({ ...labEnv, MEMBER_EXPERIENCE_ENABLED: String(!enabled),
      VERCEL_GIT_COMMIT_MESSAGE: writes[0].data.message + "\n" }), features);
  }
  assert.deepEqual(releaseFeatures({ VERCEL_GIT_COMMIT_MESSAGE: labEnv.VERCEL_GIT_COMMIT_MESSAGE }), { memberExperience: false });
  assert.throws(() => releaseFeatures({ MEMBER_EXPERIENCE_ENABLED: "1" }), /boolean/);
});

test("invalid metadata or an incorrectly configured lab fails the build", () => {
  for (const overrides of [{ VERCEL_ENV: "production" }, { VERCEL_GIT_COMMIT_REF: "main" },
    { ROLE_LAB_ENABLED: undefined }, { ROLE_LAB_PROJECT_REF: "other" }, { NEXT_PUBLIC_SUPABASE_URL: "" },
    { ROLE_LAB_ALLOW_EXTERNAL_EFFECTS: "true" }, ...[undefined, "Sync role lab from main " + sha,
      mirrorMessage(sha, flags) + ",memberExperience:0", mirrorMessage(sha, flags) + ",apiKey:1",
      mirrorMessage(sha, flags).slice(0, -1) + "x"].map(VERCEL_GIT_COMMIT_MESSAGE => ({ VERCEL_GIT_COMMIT_MESSAGE }))]) {
    assert.throws(() => releaseFeatures({ ...labEnv, ...overrides }));
  }
});

test("public snapshot retries stale aliases, never sends credentials and rejects unknown flags", async () => {
  const noWait = async () => {};
  let calls = 0;
  const request = async (url, options) => {
    assert.equal(url, "https://newavely.com/api/release-features");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    return Response.json({ revision: ++calls === 1 ? old : sha, features: flags });
  };
  assert.deepEqual(await productionFeatures(sha, request, noWait), flags);
  assert.equal(calls, 2);
  await assert.rejects(productionFeatures(old, request, noWait), /did not match/);
  for (const features of [{}, { memberExperience: "true" }, { ...flags, extra: true }]) {
    await assert.rejects(productionFeatures(sha, async () => Response.json({ revision: sha, features }), noWait), /Unexpected/);
  }
});

test("a disabled test DB blocks enabled features before push; drift after deployment fails verification", async () => {
  const env = { ROLE_LAB_DB_URL: "postgresql://postgres.xghrctxjtjnnhnpqvzav:dummy@aws-1-us-east-2.pooler.supabase.com:5432/postgres" };
  checkLabPolicy({ memberExperience: false }, {}, () => assert.fail("not needed"));
  checkLabPolicy(flags, env, (cmd, args, opts) => {
    assert.equal(cmd, "psql");
    assert.match(args.at(-1), /^select enabled from app_private.space_policy where singleton$/);
    assert.equal(opts.env.GH_TOKEN, undefined);
    return { status: 0, stdout: "t\n" };
  });
  const blocked = fixture();
  await assert.rejects(blocked.run(undefined, undefined, f =>
    checkLabPolicy(f, env, () => ({ status: 0, stdout: "f" }))), /enabled test DB policy/);
  assert.deepEqual(blocked.writes, []);
  const snapshots = [flags, { memberExperience: false }];
  await assert.rejects(fixture().run(undefined, async () => snapshots.shift()), /snapshot mismatch/);
  const stale = fixture({ current: sha, message: mirrorMessage(sha, { memberExperience: false }) });
  await assert.rejects(stale.run(), /snapshot mismatch/);
});
