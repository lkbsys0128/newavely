import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("test-only role identity projection exposes no roster fields or general client access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key, raw_app_meta_data jsonb);
      create table public.members(id uuid primary key, auth_user_id uuid, role text, status text, group_id uuid, custom_fields jsonb, name text, email text);
      insert into auth.users values
        ('00000000-0000-4000-8000-000000000001','{}'),
        ('00000000-0000-4000-8000-000000000002','{"newavely_role_lab":true}'),
        ('00000000-0000-4000-8000-000000000003','{}');
      insert into public.members(id,auth_user_id,role,status,custom_fields,name,email) values
        ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','owner','active','{"test_account":true,"private_note":"private"}','Owner','private@example.invalid'),
        ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','member','active','{"role_lab":true,"private_note":"private"}','Fixture','private@example.invalid'),
        ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003','member','active','{}','Other','private@example.invalid');`);
    await db.exec(readFileSync(new URL("../scripts/role-lab-test-setup.sql", import.meta.url), "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000002')"), error => error.code === "42501");
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(db.query("select * from public.members"), error => error.code === "42501");
    const fixture = (await db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000002')")).rows[0];
    assert.deepEqual(Object.keys(fixture).sort(), ["auth_user_id", "custom_fields", "group_id", "id", "role", "status"]);
    assert.deepEqual(fixture.custom_fields, { role_lab: true });
    assert.equal((await db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000003')")).rows.length, 0);
    assert.equal((await db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000001')")).rows.length, 1);
    await db.exec("reset role; update public.members set role='member' where id='00000000-0000-4000-8000-000000000001'; update auth.users set raw_app_meta_data='{}' where id='00000000-0000-4000-8000-000000000002'; set role service_role;");
    assert.equal((await db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000001')")).rows.length, 0);
    assert.equal((await db.query("select * from public.role_lab_read_identity('00000000-0000-4000-8000-000000000002')")).rows.length, 0);
  } finally { await db.close(); }
});
