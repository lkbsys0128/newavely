import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ESLint } from "eslint";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8" });

export function validateSha(value) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value)) throw new Error("Expected a full commit SHA.");
  return value;
}

export function lintablePaths(nulSeparated) {
  return [...new Set(nulSeparated.split("\0").filter(path => path && /\.[cm]?[jt]sx?$/.test(path)))];
}

export function changedFiles(base, head, runGit = git) {
  validateSha(head);
  if (/^0+$/.test(base)) {
    validateSha(base);
    return lintablePaths(runGit(["ls-files", "-z"]));
  }
  validateSha(base);
  // NUL delimiters and argument arrays preserve spaces and prevent shell expansion.
  return lintablePaths(runGit(["diff", "--name-only", "--diff-filter=ACMR", "-z", base, head, "--"]));
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    base: { type: "string" }, head: { type: "string" }, "dry-run": { type: "boolean", default: false },
  } });
  const head = values.head ?? git(["rev-parse", "HEAD"]).trim();
  const base = values.base ?? (process.env.CI_LINT_BASE_SHA || git(["rev-parse", `${validateSha(head)}^`]).trim());
  const candidates = changedFiles(base, head);
  const eslint = new ESLint({ cwd: root, overrideConfigFile: resolve(root, "eslint.seasonal.config.mjs") });
  const files = [];
  for (const path of candidates) {
    if (!await eslint.isPathIgnored(resolve(root, path))) files.push(path);
  }
  console.log(`Linting ${files.length} changed code file(s).`);
  if (values["dry-run"]) { console.log(JSON.stringify(files, null, 2)); return 0; }
  if (!files.length) return 0;
  const results = await eslint.lintFiles(files.map(path => resolve(root, path)));
  const output = await (await eslint.loadFormatter("stylish")).format(results);
  if (output) console.log(output);
  return results.some(result => result.errorCount > 0 || result.fatalErrorCount > 0) ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
