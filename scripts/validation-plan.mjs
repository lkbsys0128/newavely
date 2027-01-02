// No package imports. Both the working tree and the checked-out CI tree use these rules.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const testsFor = {
  docs: ["dependency-pins", "framework-maintenance", "quiet-wave"],
  home: ["community-home", "home-widget-pair", "home-recommendation", "quiet-wave", "year-end-banner"],
  postcards: ["home-widget-pair", "home-recommendation", "postcard-prayer"],
  bulletin: ["bulletin-public-reader", "bulletin-announcements", "bulletin-calendar", "bulletin-week", "bulletin-reflection"],
  studio: ["announcement-poster-studio", "announcement-template-library", "studio-design-ideas", "studio-layer-cover", "studio-weekly"],
  shared: [
    "i18n", "page-help", "editorial-design", "quiet-wave", "unified-editor-design", "mobile-dock",
    "theme", "christmas-theme", "community-home", "navigation-tools", "tab-highlights",
    "minimal-bulletin-editor", "bulletin-reflection", "dashboard-timestamps", "action-tools",
    "group-bulk-assignment", "prayer-image-link", "supabase-queries",
  ],
};

// Exact paths only. Data access, page entry points and shared logic are deliberately absent.
const groups = new Map();
function register(group, folder, files) {
  for (const file of files) groups.set(folder + file, group);
}
register("home", "src/components/", [
  "community-home.module.css", "weekly-wave.module.css", "year-end-banner.module.css",
  "weekly-wave.tsx",
]);
register("postcards", "src/components/postcards/", [
  "daily-postcard.module.css", "gifts.module.css", "seeds.tsx", "garden-rewards.tsx",
  "growth-tree.tsx", "eden-garden.tsx", "guided-minute.tsx",
]);
register("bulletin", "src/components/", [
  "bulletin-announcements.module.css", "bulletin-booklet.module.css", "bulletin-calendar.module.css",
  "bulletin-reflection.module.css", "bulletin-week.module.css",
]);
register("studio", "src/app/worship/announcements/", [
  "announcement-ui.module.css", "announcements.module.css", "design-chooser.module.css",
  "slide-fonts.module.css", "slide-output.module.css", "templates/template-library.module.css", "weekly-review.module.css",
]);
register("shared", "src/components/", ["wave-line.tsx"]);
register("shared", "src/lib/", ["i18n.ts", "interface-messages.ts"]);
register("shared", "src/app/", [
  "globals.css", "quiet-wave.css", "mobile-first.css", "autumn-theme.css", "christmas-theme.css",
  "editorial.css", "editor-design.css", "p1-ui.css", "p2-ui.css",
]);

function full(reason) {
  return { level: "full", reason, tests: [], screens: [], lint: true, types: true, build: true };
}

export function planFor(changes) {
  if (!changes.length) return full("empty diff");
  const tests = new Set(), screens = new Set();
  let types = false, lint = false;
  for (const [status, path] of changes) {
    if (status !== "A" && status !== "M") return full("deletion, rename or unusual status");
    if (path === "test/validation-ci.test.mjs") return full("CI rules");
    if (/^test\/[a-z0-9_-]+\.test\.mjs$/.test(path)) {
      tests.add(path);
      lint = true;
      continue;
    }
    const docs = ["AGENTS.md", "README.md", "DESIGN.md"].includes(path) || /^docs\/[\w./-]+\.md$/.test(path);
    const group = docs ? "docs" : groups.get(path);
    if (!group) return full("unmapped or sensitive path");
    if (/\.tsx?$/.test(path)) types = lint = true;
    if (!docs) screens.add(group);
    for (const name of testsFor[group]) tests.add("test/" + name + ".test.mjs");
  }
  const shared = screens.has("shared");
  const level = shared ? "shared" : types ? "ui" : screens.size ? "styles" : lint ? "tests" : "docs";
  return { level, tests: [...tests].sort(), screens: shared ? ["all"] : [...screens].sort(), lint, types, build: shared };
}

function changesBetween(run, base, committed) {
  // Never let rename detection hide a move out of a critical path. NULs preserve unusual filenames.
  const fields = run(["diff", "--no-renames", "--name-status", "-z", base, ...(committed ? ["HEAD"] : []), "--"]).split("\0");
  if (fields.pop() !== "" || fields.length % 2) throw new Error("Malformed git diff");
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) changes.push([fields[i], fields[i + 1]]);
  if (!committed) {
    const untracked = run(["ls-files", "--others", "--exclude-standard", "-z"]);
    for (const file of untracked.split("\0").filter(Boolean)) changes.push(["A", file]);
  }
  return changes;
}

export function ciPlan(event, base, run = git) {
  if (event !== "pull_request" && event !== "push") return full("manual or unknown event");
  if (!/^[0-9a-f]{40}$/.test(base) || /^0+$/.test(base)) return { ...full("missing base"), lintAll: true };
  try {
    return planFor(changesBetween(run, base, true));
  } catch {
    return { ...full("unavailable diff"), lintAll: true };
  }
}

export function localChanges(base = "HEAD", run = git) {
  if (base !== "HEAD" && !/^[0-9a-f]{40}$/.test(base)) throw new Error("Use a full base commit SHA");
  const changes = changesBetween(run, base, false);
  // Next dev rewrites only these generated import paths. Never ignore a committed or staged change.
  const generated = changes.findIndex(([status, path]) => status === "M" && path === "next-env.d.ts");
  if (base === "HEAD" && generated !== -1 && !run(["diff", "--cached", "--name-only", "--", "next-env.d.ts"])) {
    const original = run(["show", "HEAD:next-env.d.ts"]);
    const dev = original.replaceAll('import "./.next/types/', 'import "./.next/dev/types/');
    if (readFileSync(new URL("../next-env.d.ts", import.meta.url), "utf8") === dev) changes.splice(generated, 1);
  }
  return changes;
}

function localCommands(plan, changes) {
  const commands = [];
  const files = changes.filter(([status, path]) => status !== "D" && /\.[cm]?[jt]sx?$/.test(path)).map(([, path]) => path);
  if (files.length) commands.push(["node_modules/.bin/eslint", "-c", "eslint.seasonal.config.mjs", "--", ...files]);
  if (plan.types) commands.push(["npm", "run", "typecheck"]);
  commands.push(plan.level === "full" ? ["npm", "test"] : ["node", "--test", ...plan.tests]);
  if (plan.build) commands.push(["npm", "run", "build"], ["node", "scripts/check-client-static-blocks.mjs"]);
  if (plan.level === "full" || plan.level === "shared") commands.push(["npm", "run", "test:a11y"]);
  else if (plan.screens.length) commands.push(["npm", "run", "test:a11y", "--", "--screens=" + plan.screens.join(",")]);
  if (plan.level === "full") commands.push(["npm", "run", "test:routing"], ["npm", "run", "test:webkit"]);
  return commands;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    ci: { type: "boolean" }, base: { type: "string" }, run: { type: "boolean" },
  } });
  const env = process.env;
  const changes = values.ci ? [] : localChanges(values.base);
  const plan = values.ci ? ciPlan(env.GITHUB_EVENT_NAME, env.VALIDATION_BASE) : planFor(changes);
  console.log("Validation:", plan.level, plan.reason ?? "", plan.screens.join(","));
  if (values.ci) {
    // Never export raw diff paths. Only fixed identifiers and validated test filenames reach the workflow.
    const outputs = { level: plan.level, lint: plan.lint, lintAll: !!plan.lintAll, types: plan.types,
      build: plan.build, tests: plan.tests.join(" "), screens: plan.screens.join(",") };
    for (const [name, value] of Object.entries(outputs)) appendFileSync(env.GITHUB_OUTPUT, name + "=" + value + "\n");
  } else {
    for (const [executable, ...args] of localCommands(plan, changes)) {
      console.log(executable, ...args);
      if (!values.run) continue;
      const result = spawnSync(executable, args, { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        const log = result.stdout + result.stderr;
        const tail = log.trimEnd().split("\n").slice(-20).join("\n").slice(-3000);
        console.error(tail);
        if (tail !== log.trimEnd()) {
          const file = join(mkdtempSync(join(tmpdir(), "newavely-validation-")), "failure.log");
          writeFileSync(file, log, { mode: 0o600 });
          console.error("Full failure log:", file);
        }
        process.exit(result.status ?? 1);
      }
      console.log(result.stdout.match(/^(?:Accessibility:|ℹ pass |# pass ).*$/m)?.[0] ?? "OK");
    }
  }
}
