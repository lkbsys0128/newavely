import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("restore rehearsal behavioral checks (Python standard library; no Docker or secrets)", () => {
  const result = spawnSync("python3", [fileURLToPath(new URL("./backup_restore_test.py", import.meta.url))], {
    encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, timeout: 30_000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.match(result.stderr, /Ran 11 tests/);
});
