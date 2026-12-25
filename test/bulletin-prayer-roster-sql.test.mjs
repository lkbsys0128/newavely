import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("prayer roster RPC restricts access, audits metadata and guards concurrent edits", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const read = async () => (await db.query("select bulletin_prayer_roster_settings() as roster")).rows[0].roster;
  const save = (version, names, start = "2026-12-27") =>
    db.query("select bulletin_prayer_roster_settings($1,$2,$3)", [version, start, names]);
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select gen_random_uuid() $$;
      create function can_manage_bulletin() returns boolean language sql as $$ select current_setting('test.admin',true)='yes' $$;
      create function my_individual_permissions() returns text[] language sql as $$ select array[current_setting('test.access',true)] $$;
      create table audit(payload jsonb);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$
        begin insert into public.audit values ($5); end; $$;`);
    const sql = readFileSync(new URL("../db/101_bulletin_prayer_roster.sql", import.meta.url), "utf8");
    assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").includes(sql.trim()));
    await db.exec(sql);
    await db.exec("set role anon");
    await assert.rejects(read(), { code: "42501" });
    await db.exec("set role authenticated");
    await assert.rejects(read(), { code: "42501" });
    await db.exec("set test.access='publish'");
    await assert.rejects(save(0, ["A"]), { code: "42501" });
    await db.exec("set test.admin='yes'");
    assert.equal((await read()).version, 0);
    await save(0, ["private", "other"]);
    await assert.rejects(save(0, ["stale"]), { code: "40001" });
    await assert.rejects(db.query("select * from bulletin_prayer_roster"), { code: "42501" });
    await db.exec("set test.admin='no'; set test.access='bulletin'");
    assert.deepEqual(await read(), { version: 1, start: "2026-12-27", names: ["private", "other"] });
    await assert.rejects(save(1, ["A"], "2026-12-28"), { code: "22023" });
    for (const names of [[""], [null], ["A,B"], ["A".repeat(121)], Array(101).fill("A")]) {
      await assert.rejects(save(1, names), { code: "22023" });
    }
    await save(1, []);
    await assert.rejects(save(1, ["stale"]), { code: "40001" });
    assert.deepEqual((await read()).names, []);
    await db.exec("reset role");
    const { rows } = await db.query("select * from audit");
    assert.equal(rows.length, 2);
    assert.ok(!JSON.stringify(rows).includes("private"));
  } finally { await db.close(); }
});
