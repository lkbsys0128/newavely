import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { assessDeployments, countDeployments } from "../scripts/hobby-deployments.mjs";

const now = Date.parse("2026-11-01T12:00:00Z"); // DST ends in Seattle
const since = now - 86_400_000;
const rows = n => Array.from({ length: n }, (_, i) => ({ uid: "private-" + i, created: now - i - 1 }));
const page = (deployments, next) => Response.json({ deployments, pagination: { count: deployments.length, next } });

test("counts distinct team deployments over 24 hours, including previews, retries and non-ready states", async () => {
  const first = rows(100);
  first[0].target = "production";
  first[1].state = "ERROR";
  first[2].state = "BUILDING";
  first[3].meta = { githubCommitRef: "role-lab" };
  const cursors = [];
  const count = await countDeployments(now, "token", async (url, options) => {
    assert.equal(url.origin + url.pathname, "https://api.vercel.com/v7/deployments");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer token");
    const { until, ...filters } = Object.fromEntries(url.searchParams);
    assert.deepEqual(filters, { slug: "newave-hub", since: String(since), limit: "100" });
    cursors.push(Number(until));
    if (cursors.length === 1) return page(first, String(now - 100));
    return page([first.at(-1), { uid: "last", createdAt: String(since + 1) }, { uid: "expired", created: since }]);
  });
  assert.deepEqual(cursors, [now, now - 100]);
  assert.equal(count, 101);
});

test("alerts only on first observation above threshold, escalation or re-entry", async () => {
  for (const [n, previous, band, code] of [
    [0, undefined, "0", 0], [69, "0", "0", 0], [70, undefined, "70", 2], [84, "70", "70", 0],
    [85, "70", "85", 2], [94, "95", "85", 0], [95, "85", "95", 2], [99, "95", "95", 0],
    [100, "95", "100", 2], [100, "100", "100", 0], [70, "100", "70", 0], [85, "unknown", "85", 2],
  ]) {
    const result = await assessDeployments(now, "secret", previous, async () => page(rows(n)));
    assert.deepEqual([result.band, result.code], [band, code]);
    assert.doesNotMatch(result.message, /private-|secret|총 \d+건/);
  }
});

test("incomplete data is not counted as zero and error details never reach the summary", async () => {
  for (const read of [
    () => { throw new Error("private-error"); },
    () => new Response("private-error", { status: 403 }),
    () => Response.json({ deployments: [] }),
    () => Response.json({ deployments: [], pagination: { count: 1 } }),
    () => page([{ uid: "private-id" }]),
    () => page([{ created: now }]),
    () => page(rows(1), now),
    () => page([], now - 1),
    () => page(rows(1), "https://example.org"),
    url => Number(url.searchParams.get("until")) === now ? page(rows(100), now - 100) : new Response("", { status: 429 }),
  ]) {
    const result = await assessDeployments(now, "secret", "70", read);
    assert.equal(result.code, 1);
    assert.equal(result.band, "unknown");
    assert.doesNotMatch(result.message, /private|secret|0회/);
  }
});

test("cache holds only a band and repeated missing credentials do not trigger notification storms", t => {
  const dir = mkdtempSync(join(tmpdir(), "hobby-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, "output") };
  const run = () => spawnSync(process.execPath, ["scripts/hobby-deployments.mjs"], { env, encoding: "utf8" });
  assert.equal(run().status, 1);
  assert.equal(readFileSync(join(dir, "hobby-deployment-band"), "utf8"), "unknown");
  const repeat = run();
  assert.equal(repeat.status, 0);
  assert.match(repeat.stderr, /::warning::.*미확인/);
  assert.equal(readFileSync(env.GITHUB_OUTPUT, "utf8"), "changed=true\n");
});

test("monitor runs only on trusted main with read-only checkout and an isolated secret", () => {
  const workflow = readFileSync(new URL("../.github/workflows/hobby-deployments.yml", import.meta.url), "utf8");
  assert.match(workflow, /cron: "7,22,37,52 \* \* \* \*"/);
  assert.match(workflow, /github.repository == 'lkbsys0128\/newavely' && github.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.doesNotMatch(workflow, /pull_request|: write|upload-artifact|npm install|--token/);
  assert.equal(workflow.match(/secrets\./g).length, 1);
  assert.match(workflow, /!inputs.verify_only[^\n]*\n +env:\n +VERCEL_USAGE_TOKEN: .*secrets.VERCEL_USAGE_TOKEN.*\n +run: node scripts\/hobby-deployments.mjs/);
  assert.match(workflow, /!cancelled\(\) && steps.check.outputs.changed == 'true'/);
});

test("only explicitly named no-preview branches opt out of automatic Vercel deployments", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(config.git.deploymentEnabled, { "no-preview-*": false });
});
