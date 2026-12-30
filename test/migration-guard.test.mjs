import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationGuard } from "../scripts/migration-guard.mjs";
import { approvalKey, migrationPlan, migrationsFromDisk } from "../scripts/role-lab-migrations.mjs";
import { automaticKeys, preflight } from "../scripts/role-lab-review.mjs";

const filename = "137_example.sql";
const guard = migrationGuard(filename);
const safe = "alter table public.members add column example text;";
const data = "insert into counter values (1);";

test("new SQL must be guarded even with manual approval; classification still checks the entire body", () => {
  assert.doesNotThrow(() => automaticKeys(migrationsFromDisk()));
  const files = migrationsFromDisk().filter(([name]) => name < "137");
  const check = (sql, approved = false) =>
    preflight([{ filename, sql, approved, sha256: "test" }], [["A", filename]]);
  assert.equal(migrationGuard("136_previous.sql"), "");
  assert.throws(() => migrationGuard("../137_example.sql"));
  for (const bad of [safe, guard, guard + "-- empty", guard + "commit;" + safe, guard + "rollback;",
    guard.replace("137_", "138_") + safe, guard.replace("raise exception", "raise notice") + safe]) {
    assert.throws(() => check(bad, true));
  }
  assert.deepEqual(check(guard + safe), []);
  assert.equal(check(guard + data).length, 1);
  assert.deepEqual(check(guard + data, true), []);
  const inputs = [...files, [filename, Buffer.from(guard + safe)]];
  const key = approvalKey(migrationPlan(inputs).at(-1));
  assert.ok(automaticKeys(inputs).split(" ").includes(key));
  assert.ok(!automaticKeys([...files, [filename, Buffer.from(guard + data)]]).includes(filename));
  assert.throws(() => automaticKeys([...files, [filename, Buffer.from(safe)]]));
});

test("migration and history commit together; replay cannot run the body or append another version", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
      create table counter(value int);`);
    const apply = (version, file, body, name = file.slice(0, -4)) => db.transaction(async tx => {
      const sql = migrationGuard(file) + body;
      await tx.exec(sql);
      await tx.query("insert into supabase_migrations.schema_migrations values ($1,$2,array[$3::text])",
        [version, name, sql]);
    });
    await assert.rejects(apply("t0", filename, data + "select 1/0;"), /division by zero/);
    await apply("t1", filename, data);
    await assert.rejects(apply("t2", filename, data), /ALREADY_APPLIED 137/);
    await assert.rejects(apply("t3", "137_renamed.sql", "select 1/0;"), /ALREADY_APPLIED 137/);
    await apply("t4", "138_next.sql", data, "other_name");
    await assert.rejects(apply("t5", "138_retry.sql", data), /ALREADY_APPLIED 138/);
    await db.exec("insert into supabase_migrations.schema_migrations values ('t6','139_legacy',null)");
    await assert.rejects(apply("t7", "139_new.sql", data), /ALREADY_APPLIED 139/);
    await db.exec("create schema role_lab_sync; create table role_lab_sync.applied(version integer primary key); insert into role_lab_sync.applied values (140);");
    await assert.rejects(apply("t8", "140_lab.sql", data), /ALREADY_APPLIED 140/);
    await db.exec("begin isolation level repeatable read");
    await assert.rejects(db.exec(migrationGuard("141_test.sql")), /MIGRATION_ISOLATION/);
    await db.exec("rollback");
    assert.equal((await db.query("select count(*)::int n from counter")).rows[0].n, 2);
    assert.equal((await db.query("select count(*)::int n from supabase_migrations.schema_migrations")).rows[0].n, 3);
  } finally {
    await db.close();
  }
});
