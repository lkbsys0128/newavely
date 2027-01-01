import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { sharedFlags } from "../src/lib/release-features.mjs";

// Only sharedFlags is shipped. These other classifications are CI-only.
const platform = ["NODE_ENV", "NEXT_PUBLIC_VERCEL_ENV", "VERCEL_ENV", "VERCEL_GIT_COMMIT_SHA", "VERCEL_GIT_COMMIT_REF", "VERCEL_GIT_COMMIT_MESSAGE"];
const isolated = [
  "NW_SLIDES_MODE", "NW_SLIDES_PRODUCTION_REF", "NW_SLIDES_QUEUE_WORKER_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET",
  "ROLE_LAB_ENABLED", "ROLE_LAB_URL", "ROLE_LAB_PROJECT_REF", "ROLE_LAB_SIGNING_SECRET", "ROLE_LAB_IDENTITIES_JSON",
  "ROLE_LAB_ALLOW_EXTERNAL_EFFECTS", "PERFORMANCE_LOGGING", "YEAR_END_PHOTO_PREVIEW_TOKEN",
];
const external = [
  "POSTER_PREVIEW_STORAGE_KEY",
  "WEB_PUSH_VAPID",
  "PASTORAL_PRAYER_EMAIL",
  "NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID", "NEXT_PUBLIC_GOOGLE_FEDCM_BUTTON",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY", "GOOGLE_SHEET_ID", "GOOGLE_SHEET_NAME",
  "NEW_FAMILY_SHEET_ID", "NEW_FAMILY_SHEET_NAME", "SERPAPI_API_KEY", "OPENAI_API_KEY", "OPENAI_PRAYER_MODEL",
  "PRAYER_GENERATION_ENABLED", "PRAYER_GENERATION_PROVIDER", "PRAYER_AGENT_TRIGGER_ID", "PRAYER_AGENT_ACCESS_TOKEN",
  "PRAYER_AGENT_SIGNING_SECRET", "PRAYER_AGENT_APP_URL", "BULLETIN_AI_MODEL", "BULLETIN_AI_ENABLED",
];

function reads(file, source) {
  const keys = new Set();
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const isEnv = node => ["env", "process.env"].includes(node.getText(ast));
  function visit(node) {
    if (ts.isPropertyAccessExpression(node) && isEnv(node.expression)) keys.add(node.name.text);
    if (ts.isElementAccessExpression(node) && isEnv(node.expression)) {
      if (ts.isStringLiteralLike(node.argumentExpression)) keys.add(node.argumentExpression.text);
      else if (!["src/lib/google-sheets.ts", "src/lib/release-features.mjs"].includes(file) ||
          node.argumentExpression.getText(ast) !== "name") assert.fail(file + ": classify dynamic environment read");
    }
    if (ts.isVariableDeclaration(node) && node.initializer && isEnv(node.initializer) && ts.isObjectBindingPattern(node.name)) {
      for (const item of node.name.elements) keys.add((item.propertyName ?? item.name).text);
    }
    if (ts.isCallExpression(node) && node.expression.getText(ast) === "getRequiredEnv") {
      assert.ok(ts.isStringLiteralLike(node.arguments[0]), file + ": use a literal environment key");
      keys.add(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return [...keys];
}

test("every app environment key needs a role lab decision; shared flags use the release resolver only", () => {
  const local = [...platform, ...isolated, ...external];
  const shared = Object.values(sharedFlags);
  const classified = new Set([...local, ...shared]);
  assert.equal(classified.size, local.length + shared.length, "Conflicting environment categories");
  const example = new Set([...readFileSync(".env.example", "utf8").matchAll(/^([A-Z0-9_]+)=/gm)].map(m => m[1]));
  for (const key of example) assert.ok(classified.has(key), "Unclassified environment key: " + key);
  for (const [key, name] of Object.entries(sharedFlags)) {
    assert.match(key, /^[a-z][a-zA-Z0-9]*$/);
    assert.match(name, /^[A-Z_0-9]+_ENABLED$/);
    assert.ok(example.has(name), "Missing shared feature in .env.example: " + name);
  }
  const files = readdirSync("src", { recursive: true }).filter(f => /\.[cm]?[tj]sx?$/.test(f)).map(f => "src/" + f);
  for (const file of [...files, "next.config.ts"]) {
    const source = readFileSync(file, "utf8");
    if (!/env|getRequiredEnv/.test(source)) continue;
    for (const name of reads(file, source)) {
      assert.ok(classified.has(name), file + ": unclassified environment key " + name);
      assert.ok(!shared.includes(name), file + ": use releaseFeatures for " + name);
    }
  }
});

test("environment classification covers literal helpers, computed keys and destructuring", () => {
  assert.deepEqual(reads("app.ts", `
    const { FIRST: first } = process.env;
    const second = env?.SECOND;
    const third = process.env["THIRD"];
    getRequiredEnv("FOURTH");
  `), ["FIRST", "SECOND", "THIRD", "FOURTH"]);
  assert.throws(() => reads("app.ts", "process.env[key]"), /dynamic/);
});
