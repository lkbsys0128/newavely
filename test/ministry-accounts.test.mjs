import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(file, "utf8");
const name = "174_ministry_accounts.sql";
const [base, tail] = read("db/schema.sql").split("-- " + name + "\n");
const migration = read("db/" + name);

test("a dedicated account requires admin approval and remains assignable outside people statistics", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const [admin, person, team, duplicate] = Array.from({ length: 4 }, () => crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + id + "';");
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const scalar = async (sql, params) => Object.values((await rows(sql, params))[0])[0];
  const approve = request => scalar("select public.approve_ministry_account($1,' Music ')", [request]);
  const register = () => scalar("select public.request_account_registration('Music')");
  try {
    assert.equal(tail.split(/^-- \d{3}_/m)[0].trim(), migration.slice(migration.indexOf("-- Keep account")).trim());
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;" +
      "create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated,service_role;" +
      "create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);");
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(base);
    await db.exec(migration);
    await db.exec("update app_private.space_policy set enabled=true");
    await db.query("insert into auth.users(id,email) values ($1,'admin@example.test'),($2,'person@example.test'),($3,'team@example.test'),($4,'existing@example.test')",
      [admin, person, team, duplicate]);
    await db.query("insert into public.members(id,auth_user_id,name,role,email) values ($1,$1,'Admin','admin',null),($2,$2,'Person','member','existing@example.test')", [admin, person]);
    await db.exec("insert into public.members(name,custom_fields) values ('Demo','{\"test_account\":true}')");
    await db.exec("set role anon");
    await assert.rejects(approve(person), { code: "42501" });
    await login(team);
    const request = await register();
    await assert.rejects(approve(request), { code: "42501" });
    await login(duplicate);
    const second = await register();
    await login(person);
    await assert.rejects(approve(request), { code: "42501" });
    await login(admin);
    await assert.rejects(approve(second), /이메일/);
    assert.equal(await scalar("select status from member_link_requests where id=$1", [second]), "pending");
    await approve(request);
    await assert.rejects(approve(request), /신규 요청/);
    const id = await scalar("select id from members where auth_user_id=$1", [team]);
    assert.deepEqual(await rows("select name, role,status,custom_fields->>'ministry_account' as flag, custom_fields ? 'onboarding_status' as pending from members where id=$1", [id]),
      [{ name:"Music", role:"member", status:"active", flag:"true", pending:false }]);
    assert.equal(await scalar("select status from member_link_requests where id=$1", [request]), "approved");
    await assert.rejects(db.query("update members set custom_fields=custom_fields||'{\"test_account\":true}' where id=$1", [id]), { code:"22023" });
    await login(team);
    assert.deepEqual(await scalar("select public.worship_team_assignments()"), []);
    await assert.rejects(db.query("update members set custom_fields=custom_fields-'ministry_account' where id=$1", [id]), { code:"42501" });
    await login(admin);
    await db.query("select public.set_worship_team_assignments($1, array['music'], '{}'::text[])", [id]);
    await login(team);
    assert.deepEqual(await scalar("select public.my_worship_access()->'teams'"), ["music"]);
    assert.equal(await scalar("select public.my_sunday_worship($1,$2,'worship_status')->>'state'", [team,id]), "unavailable");
    assert.equal(await scalar("select custom_fields->>'ministry_account' from get_public_dashboard_members() where id=$1", [id]), "true");
    assert.equal(await scalar("select member_count::int from get_public_permission_role_counts() where role='member'"), 2); // Person and pending duplicate
    await db.exec("reset role");
    assert.equal(await scalar("select app_private.checklist_member($1)", [id]), false);
    assert.equal(await scalar("select count(*)::int from audit_logs where action='member_link_request.approve' and target_id=$1", [request]), 1);
  } finally {
    await db.close();
  }
});
