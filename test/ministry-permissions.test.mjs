import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("four independent ministry grants work on registered members without changing roles", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await db.exec(read("db/037_assistant_role.sql"));
    await db.exec("grant select on members,groups,deleted_auth_users,attendance_events to authenticated; grant insert on attendance_events to authenticated;");
    assert.ok(read("db/schema.sql").trimEnd().endsWith(read("db/074_ministry_permissions.sql").trimEnd()));
    const results = await db.exec(read("test/sql/ministry-permissions.sql"));
    assert.equal(results.at(-2).rows[0].ministry_tasks,"passed");
    assert.equal((await db.query("select count(*)::int as n from members")).rows[0].n,0);
  } finally { await db.close(); }
});
