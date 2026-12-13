import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("hosted bulletin probe checks roles, snapshots, conflicts and rollback", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await db.exec(read("db/037_assistant_role.sql"));
    await db.exec("grant select on members,groups,deleted_auth_users to authenticated;");
    const report = await db.exec(read("scripts/audit/verify-hosted-bulletin-rollback.sql"));
    const checks = report.find(result => result.fields.some(field => field.name === "passed")).rows;
    assert.equal(checks.length, 28);
    assert.deepEqual(checks.filter(check => !check.passed), []);
    assert.equal(checks.filter(check => check.allowed).length, 4);
    const leftovers = await db.query(`select
      (select count(*)::int from auth.users) as users,
      (select count(*)::int from members) as members,
      (select count(*)::int from bulletin) as bulletins,
      (select count(*)::int from audit_logs) as audits,
      to_regclass('pg_temp.bulletin_probe_results') is not null as has_probe_table`);
    assert.deepEqual(leftovers.rows[0], { users:0,members:0,bulletins:0,audits:0,has_probe_table:false });
  } finally { await db.close(); }
});
