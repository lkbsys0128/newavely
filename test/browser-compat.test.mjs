import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

function legacyBrowser() {
  const source = readFileSync(new URL("../src/lib/browser-compat.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const timers = [];
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, AbortSignal: {}, AbortController,
    crypto: { getRandomValues: bytes => bytes.fill(255) },
    setTimeout: (fire, ms) => timers.push({ fire, ms }),
  });
  return { ...exports, timers };
}

test("Chrome 91 creates v4 request IDs with Web Crypto and isolates nested bulletin edits", () => {
  const { newUuid, cloneBulletinData } = legacyBrowser();
  assert.equal(newUuid(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
  const draft = { sections: [{ rows: [{ title: "주보", visible: false }] }] };
  const copy = cloneBulletinData(draft);
  assert.equal(JSON.stringify(copy), JSON.stringify(draft));
  copy.sections[0].rows[0].title = "변경";
  assert.equal(draft.sections[0].rows[0].title, "주보");
});

test("Chrome 91 request timeout still aborts only its own request at the specified deadline", () => {
  const { timeoutSignal, timers } = legacyBrowser();
  const inbox = timeoutSignal(12000);
  const note = timeoutSignal(15000);
  assert.deepEqual(timers.map(t => t.ms), [12000, 15000]);
  assert.equal(inbox.aborted, false);
  timers[0].fire();
  assert.ok(inbox.aborted);
  assert.equal(note.aborted, false);
  timers[1].fire();
  assert.ok(note.aborted);
});

test("modern browsers retain native UUID, timeout and structured clone support", () => {
  const { newUuid, timeoutSignal, cloneBulletinData } = loadTsModule("../src/lib/browser-compat.ts");
  assert.match(newUuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(timeoutSignal(1000) instanceof AbortSignal);
  assert.ok("missing" in cloneBulletinData({ missing: undefined }));
});
