import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ciPlan, localChanges, planFor } from "../scripts/validation-plan.mjs";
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


const changed = (...paths) => planFor(paths.map(path => ["M", path]));
const homeCss = "src/components/community-home.module.css";
const giftsCss = "src/components/postcards/gifts.module.css";

test("documentation and test-only edits run specific tests without building the app", () => {
  const docs = changed("AGENTS.md", "docs/member-experience.md", "README.md");
  assert.equal(docs.level, "docs");
  assert.ok(docs.tests.includes("test/framework-maintenance.test.mjs"));
  assert.equal(docs.build || docs.types || docs.lint, false);
  assert.deepEqual(docs.screens, []);
  const single = changed("test/quiet-wave.test.mjs");
  assert.equal(single.level, "tests");
  assert.equal(single.lint, true);
  assert.deepEqual(single.tests, ["test/quiet-wave.test.mjs"]);
});

test("screen groups combine without dropping tests or running unrelated suites", () => {
  const styles = changed(homeCss, giftsCss, "test/home-widget-pair.test.mjs");
  assert.equal(styles.level, "styles");
  assert.equal(styles.lint, true);
  assert.deepEqual(styles.screens, ["home", "postcards"]);
  assert.equal(styles.types || styles.build, false);
  assert.ok(styles.tests.includes("test/postcard-prayer.test.mjs"));
  assert.equal(styles.tests.filter(file => file === "test/home-widget-pair.test.mjs").length, 1);
  assert.ok(!styles.tests.some(file => /attendance|auth|migration/.test(file)));
  const ui = changed(homeCss, "src/components/postcards/seeds.tsx");
  assert.equal(ui.level, "ui");
  assert.ok(ui.types && ui.lint && !ui.build);
  const combined = changed("src/app/globals.css", giftsCss, "src/lib/i18n.ts");
  assert.equal(combined.level, "shared");
  assert.ok(combined.types && combined.lint && combined.build);
  assert.deepEqual(combined.screens, ["all"]);
  assert.ok(combined.tests.includes("test/postcard-prayer.test.mjs"));
  for (const file of [...combined.tests, ...changed("src/components/bulletin-week.module.css",
    "src/app/worship/announcements/slide-output.module.css").tests]) {
    assert.ok(readFileSync(new URL("../" + file, import.meta.url), "utf8").length);
  }
});

test("critical, unknown, deleted and renamed paths always retain the entire validation gate", () => {
  for (const path of ["db/schema.sql", "src/app/api/member-space/route.ts", "src/lib/rbac.ts",
    "src/components/postcards/weekly-challenge.tsx", "src/components/attendance-overview.module.css",
    "src/lib/supabase/request-auth.ts", "src/app/page.tsx", "package-lock.json", "scripts/validation-plan.mjs",
    "test/validation-ci.test.mjs", ".github/workflows/validate.yml", "test/a\nlevel=docs.test.mjs",
    "src/components/unmapped.module.css", "test/helpers/load-app-module.mjs"]) {
    const result = changed(homeCss, path, "README.md");
    assert.equal(result.level, "full", path);
    assert.ok(result.types && result.build && result.lint);
  }
  for (const status of ["D", "T", "U", "R100"]) assert.equal(planFor([[status, homeCss]]).level, "full");
  assert.equal(planFor([]).level, "full");
});

test("CI uses the full commit diff and manual or unavailable comparisons take the safe path", () => {
  for (const event of ["push", "pull_request"]) {
    const result = ciPlan(event, base, args => {
      assert.deepEqual(args, ["diff", "--no-renames", "--name-status", "-z", base, "HEAD", "--"]);
      return "M\0" + homeCss + "\0A\0docs/info.md\0";
    });
    assert.equal(result.level, "styles");
  }
  const skip = () => assert.fail("no git lookup expected");
  assert.equal(ciPlan("workflow_dispatch", base, skip).level, "full");
  for (const sha of ["", "--all", "0".repeat(40), undefined]) assert.equal(ciPlan("push", sha, skip).level, "full");
  assert.equal(ciPlan("push", base, () => { throw new Error("no base"); }).lintAll, true);
  assert.equal(ciPlan("push", base, () => "M\0README.md").level, "full");
  assert.equal(ciPlan("push", base, () => "D\0src/app/page.tsx\0A\0docs/new.md\0").level, "full");
});

test("local planning includes staged, unstaged and newly created files", () => {
  const local = localChanges("HEAD", args => {
    if (args[0] === "ls-files") return "db/new.sql\0";
    assert.deepEqual(args.slice(-2), ["HEAD", "--"]);
    return "M\0" + homeCss + "\0";
  });
  assert.equal(planFor(local).level, "full");
  assert.throws(() => localChanges("--cached"), /SHA/);
});

test("the required job always runs, keeps the PR migration guard and selects one test path", () => {
  const workflow = readFileSync(new URL("../.github/workflows/validate.yml", import.meta.url), "utf8");
  const steps = workflow.split("      - name: ");
  assert.doesNotMatch(steps[0], /paths(-ignore)?:|\bif:/);
  const step = title => steps.find(value => value.startsWith(title + "\n"));
  assert.match(step("Select checks from the exact change set"), /VALIDATION_BASE: \$\{\{ steps.merge_base.outputs.base \|\| github.event.before \}\}/);
  assert.match(step("Check production DB migration integrity before merge"), /if: github.event_name == 'pull_request'\n/);
  assert.match(step("Run related tests"), /if: steps.plan.outputs.level != 'full'/);
  assert.match(step("Check affected screens in Chrome"), /--screens="\$SCREENS"/);
  assert.match(step("Check dark mode accessibility in Chrome"), /level == 'full' \|\| steps.plan.outputs.level == 'shared'/);
  for (const command of ["npm test", "npm run test:routing", "npm run test:webkit"]) {
    assert.match(steps.find(value => value.includes("run: " + command)), /if: steps.plan.outputs.level == 'full'/);
  }
});
