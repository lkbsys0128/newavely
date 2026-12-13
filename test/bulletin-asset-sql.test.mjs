import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

function expandFixture(path) {
  return readFileSync(path, "utf8").split("\n").map(line => {
    const include = line.match(/^\\ir\s+(.+)$/);
    if (include) return expandFixture(resolve(dirname(path), include[1].trim()));
    return /^\\(?:set|echo)\b/.test(line) ? "" : line;
  }).join("\n");
}

test("web bulletin Storage RLS preserves latest, hidden, draft and role boundaries", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(expandFixture(fileURLToPath(new URL("./sql/web-bulletin-assets.sql", import.meta.url))));
    assert.equal((await db.query("select to_regclass('public.bulletin') as remaining")).rows[0].remaining, null);
  } finally { await db.close(); }
});
