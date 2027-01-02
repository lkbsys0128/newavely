import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const schema = read("db/schema.sql");
const migration = read("db/169_legacy_role_helper_execute.sql");
const helperNames = [
  "current_member_id", "current_member_role", "current_member_status", "current_member_group_id",
  "can_manage_attendance", "can_manage_attendance_events", "can_manage_members", "can_read_members",
].sort();
test("169 requires identical helper grants in production and Role Lab", () => {
  const exceptions = JSON.parse(read("scripts/db-drift-exceptions.json"));
  for (const name of helperNames) {
    const key = `routine ACL:public.${name}()`;
    assert.equal(Object.hasOwn(exceptions, key), false, key);
  }
});

const expectedPublic = [
  "get_latest_prayer_meeting", "get_public_bulletin", "get_public_important_links",
  "get_seasonal_setting", "is_public_bulletin_asset",
  "checkpoint_prayer_resource_review", "claim_prayer_response_result", "commit_prayer_research_step",
  "complete_prayer_generation_request", "get_prayer_generation_task", "get_prayer_resource_research",
  "record_prayer_api_usage", "report_prayer_generation_status", "reserve_prayer_research_step",
  "reserve_prayer_resource_retry", "save_prayer_generation_draft",
].sort();

const uid = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

async function setup(db, schemaSQL) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon, authenticated,service_role;
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);`);
  await db.exec(read("test/sql/storage-fixture.sql"));
  await db.exec(schemaSQL);
  await db.exec(`insert into auth.users(id,email) values ('${uid}','fixture-a@example.test'),('${other}','fixture-b@example.test');
    insert into members(name,auth_user_id) select email,id from auth.users on conflict(auth_user_id) do nothing;
    update members set status='active',role='member';
    insert into attendance_events(event_date) values ('2026-12-27');
    insert into attendance_records(event_id,member_id) select e.id,m.id from attendance_events e cross join members m;`);
}

async function privileges(db) {
  return (await db.query(`select p.proname, pg_get_function_identity_arguments(p.oid) as args,
    has_function_privilege('anon',p.oid,'EXECUTE') as anon,
    has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,
    has_function_privilege('service_role',p.oid,'EXECUTE') as service_role
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef order by p.proname,args`)).rows;
}
async function result(db, sql) { return (await db.query(sql)).rows; }

async function exercise(db) {
  const checks = [];
  for (const [role, expected] of Object.entries({owner:2,admin:2,leader:2,staff:2,assistant:2,welcome:1,member:1})) {
    await db.exec(`reset role; update members set role='${role}',status='active' where auth_user_id='${uid}';
      set role authenticated; set request.jwt.claim.sub='${uid}';`);
    checks.push({role, roles:await result(db,`select current_member_role() as role,current_member_status() as status, current_member_id() as id, current_member_group_id() as group_id,
        can_manage_attendance() as attendance, can_manage_attendance_events() as events, can_manage_members() as manage_members,can_read_members() as read_members`),
      attendance:await result(db,"select count(*)::int as count from attendance_records")});
    assert.equal(checks.at(-1).attendance[0].count,expected,role);
  }
  for (const status of ["new","inactive"]) {
    await db.exec(`reset role; update members set role='member',status='${status}' where auth_user_id='${uid}';
      set role authenticated; set request.jwt.claim.sub='${uid}';`);
    checks.push({status, state:await result(db,"select current_member_role() as role,current_member_status() as status,can_manage_members() as manage_members")});
  }
  await db.exec("reset role; set role anon; reset request.jwt.claim.sub;");
  for (const rpc of ["get_latest_prayer_meeting", "get_public_bulletin","get_public_important_links","get_seasonal_setting"]) {
    checks.push({rpc,response:await result(db,"select "+rpc+"() as response")});
  }
  // Public asset checking must remain callable, without granting storage access.
  checks.push({asset:await result(db,"select is_public_bulletin_asset('fixture/unpublished.png') as allowed")});
  await db.exec("reset role");
  return checks;
}

test("restrict eight legacy role helpers without changing authenticated behavior or other definer RPC access", {timeout:120000}, async () => {
  const db = new PGlite();
  try {
    const body = migration.slice(migration.indexOf("-- These session"));
    const [base, fresh] = schema.split("-- 169_legacy_role_helper_execute.sql\n");
    assert.equal(fresh.split(/^-- \d{3}_/m)[0].trim(), body.trim(), "fresh schema must include the reviewed SQL");
    await setup(db,base);
    const before = await privileges(db);
    assert.deepEqual(before.filter(r=>r.anon).map(r=>r.proname).sort(),[...helperNames,...expectedPublic].sort());
    const baseline = await exercise(db);
    await db.exec(migration);
    const after = await privileges(db);
    assert.deepEqual(after,before.map(r=>helperNames.includes(r.proname)&&!r.args?{...r,anon:false}:r));
    assert.deepEqual(after.filter(r=>r.anon).map(r=>r.proname).sort(),expectedPublic);
    assert.deepEqual(await exercise(db),baseline);
    await db.exec("set role anon; reset request.jwt.claim.sub;");
    for (const name of helperNames) await assert.rejects(db.query("select "+name+"()"),/permission denied/);
    await db.exec("reset role");
    for (const name of helperNames) {
      const rows = await result(db,`select has_function_privilege('authenticated','public.${name}()','EXECUTE') as a,
        has_function_privilege('service_role','public.${name}()','EXECUTE') as s`);
      assert.deepEqual(rows,[{a:true,s:true}]);
    }
    await db.exec("insert into supabase_migrations.schema_migrations(version,name,statements) values ('169','169_legacy_role_helper_execute',array['recorded'])");
    await assert.rejects(db.exec(migration),/NEWAVELY_MIGRATION_ALREADY_APPLIED 169/);
  } finally { await db.close(); }
});

test("fresh schema matches guarded migration grants without default PUBLIC executable helpers", {timeout:120000}, async () => {
  const db = new PGlite();
  try {
    await setup(db,schema);
    const rows=await privileges(db);
    assert.deepEqual(rows.filter(r=>r.anon).map(r=>r.proname).sort(),expectedPublic);
    for (const name of helperNames) {
      const p=rows.find(r=>r.proname===name&&!r.args);
      assert.deepEqual(p,{proname:name,args:"",anon:false,authenticated:true,service_role:true});
      const actualAcl=await result(db,`select exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE') as public_exec from pg_proc p where p.oid='public.${name}()'::regprocedure`);
      assert.deepEqual(actualAcl,[{public_exec:false}]);
    }
    await exercise(db);
  } finally { await db.close(); }
});
