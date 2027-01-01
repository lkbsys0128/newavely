import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validationBase } from "../scripts/pr-validation-base.mjs";
import { changedFiles, lintablePaths, validateSha } from "../scripts/lint-changed.mjs";

const base = "a".repeat(40), head = "b".repeat(40);

test("changed lint preserves filenames and limits checks to code files", () => {
  assert.deepEqual(lintablePaths("src/a.ts\0src/a.ts\0src/with space.tsx\0test/quoted'name.mjs\0-x.js\0docs/a.md\0db/001.sql\0"),
    ["src/a.ts", "src/with space.tsx", "test/quoted'name.mjs", "-x.js"]);
  assert.deepEqual(lintablePaths(""), []);
});

test("changed lint compares exact commits and excludes deleted files", () => {
  let args;
  assert.deepEqual(changedFiles(base, head, input => { args = input; return "src/new.ts\0"; }), ["src/new.ts"]);
  assert.deepEqual(args, ["diff", "--name-only", "--diff-filter=ACMR", "-z", base, head, "--"]);
  assert.deepEqual(changedFiles("0".repeat(40), head, input => {
    assert.deepEqual(input, ["ls-files", "-z"]); return "src/a.ts\0";
  }), ["src/a.ts"]);
});

test("invalid revisions fail closed rather than becoming Git options or shell commands", () => {
  for (const value of ["", "main", "--output=x", "HEAD; touch x", "a".repeat(39), "0", "g".repeat(40)]) {
    assert.throws(() => validateSha(value));
    assert.throws(() => changedFiles(value, head, () => assert.fail("must not execute git")));
    assert.throws(() => changedFiles(base, value, () => assert.fail("must not execute git")));
  }
  assert.equal(validateSha(base), base);
  assert.equal(validateSha("c".repeat(64)), "c".repeat(64));
});

test("validation workflow is credential-free, pinned and separate from deployments", () => {
  const workflow = readFileSync(new URL("../.github/workflows/validate.yml", import.meta.url), "utf8");
  assert.match(workflow, /pull_request:\s+branches: \[main\]/);
  assert.match(workflow, /push:\s+branches: \[main\]/);
  assert.doesNotMatch(workflow, /pull_request_target|secrets\.|environment:|--prod|vercel |supabase |workflow_run|write-all/);
  assert.match(workflow, /permissions:\s+contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /package-manager-cache: false/);
  assert.match(workflow, /timeout-minutes: 20/);
  assert.match(workflow, /cancel-in-progress: true/);
  const actions = [...workflow.matchAll(/uses: ([^\s]+)/g)].map(match => match[1]);
  assert.equal(actions.length, 2);
  for (const action of actions) assert.match(action, /^actions\/(?:checkout|setup-node)@[a-f0-9]{40}$/);
  for (const command of ["npm ci --ignore-scripts --no-audit", "npm run lint:changed", "npm run typecheck", "npm test", "npm run build", "npm run test:a11y", "npm run test:routing"]) {
    assert.ok(workflow.includes(`run: ${command}`));
  }
  assert.equal(readFileSync(new URL("../.node-version", import.meta.url), "utf8").trim(), "24.23.0");
  assert.match(workflow, /run: node_modules\/\.bin\/playwright-core install --with-deps webkit[\s\S]*run: npm run test:webkit/);
});

test("PR migration and lint checks follow the tested main parent without trusting a different head", () => {
  const newer = "c".repeat(40);
  const calls = [];
  assert.equal(validationBase(base, head, () => base + " " + head), base);
  assert.equal(validationBase(base, head, args => {
    calls.push(args);
    return newer + " " + head;
  }), newer);
  assert.deepEqual(calls[1], ["merge-base", "--is-ancestor", base, newer]);
  for (const invalid of [base, head + " " + base, base + " " + head + " " + newer]) {
    assert.throws(() => validationBase(base, head, () => invalid), /Checkout/);
  }
  assert.throws(() => validationBase(base, head, args => {
    if (args[0] === "show") return newer + " " + head;
    throw new Error("unrelated");
  }), /unrelated/);
  assert.throws(() => validationBase("", head, () => assert.fail()), /Invalid/);
  const workflow = readFileSync(new URL("../.github/workflows/validate.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("EVENT_BASE: ${{ github.event.pull_request.base.sha }}"));
  assert.ok(workflow.includes("EVENT_HEAD: ${{ github.event.pull_request.head.sha }}"));
  assert.ok(workflow.includes("MIGRATION_PR_BASE: ${{ steps.merge_base.outputs.base }}"));
  assert.ok(workflow.includes("run: node scripts/production-migration-review.mjs"));
  assert.doesNotMatch(workflow, /ROLE_LAB_SQL_APPROVALS|ROLE_LAB_DB_URL/);
  assert.ok(workflow.includes("CI_LINT_BASE_SHA: ${{ steps.merge_base.outputs.base || github.event.before }}"));
});
