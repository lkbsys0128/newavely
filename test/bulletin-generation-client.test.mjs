import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";
const require = createRequire(import.meta.url);
function client(fetch, enabled = "true", extraEnv = {}) {
  const source = readFileSync(new URL("../src/lib/bulletin-generation-server.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loadedModule = { exports: {} };
  new vm.Script(code).runInNewContext({ module: loadedModule, exports: loadedModule.exports, AbortSignal, fetch,
    process: { cwd: () => fileURLToPath(new URL("..", import.meta.url)), env: { OPENAI_API_KEY: "test-only-key", BULLETIN_AI_MODEL: "configured-test-model", BULLETIN_AI_ENABLED: enabled, ...extraEnv } },
    require: name => name === "server-only" ? {} : ["./bulletin-generation", "./role-lab-config"].includes(name) ? loadTsModule(`../src/lib/${name.slice(2)}.ts`) : require(name),
  });
  return loadedModule.exports;
}
test("bulletin provider is opt-in and sends private server auth with strict structured output", async () => {
  let calls = 0;
  const { generateBulletinPart } = client(async (url, options) => {
    calls++; assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-only-key");
    const body = JSON.parse(options.body); assert.equal(body.model, "configured-test-model");
    assert.equal(body.store, false); assert.equal(body.tools, undefined); assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.schema.additionalProperties, false);
    return { ok: true, json: async () => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ title: "Light", text: "Full translation", warnings: [] }) }] }], usage: { input_tokens: 12, output_tokens: 15, total_tokens: 27 } }) };
  });
  const result = await generateBulletinPart("sermon", { title: "빛", manuscript: "설교 원문" });
  assert.equal(result.raw.text, "Full translation"); assert.equal(result.usage.total_tokens, 27); assert.equal(calls, 1);
  const disabled = client(async () => { throw new Error("must not fetch"); }, "false");
  await assert.rejects(disabled.generateBulletinPart("sermon", {}), /not_configured/);
  const lab = client(async () => { throw new Error("must not fetch"); }, "true", { ROLE_LAB_ENABLED: "true" });
  await assert.rejects(lab.generateBulletinPart("sermon", {}), /not_configured/);
});
test("incomplete, refused, and rate-limited responses never become completed drafts", async () => {
  for (const payload of [{ status: "incomplete" }, { status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] }]) {
    const api = client(async () => ({ ok: true, json: async () => payload }));
    await assert.rejects(api.generateBulletinPart("sermon", {}), /incomplete_output|invalid_output/);
  }
  let calls = 0; const api = client(async () => { calls++; return { ok: false, status: 429 }; });
  await assert.rejects(api.generateBulletinPart("sermon", {}), /rate_limit/); assert.equal(calls, 1);
});
