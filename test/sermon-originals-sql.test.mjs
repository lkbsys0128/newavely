import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const read = name => readFileSync(name, "utf8");
const name = "171_sermon_originals.sql";
const schema = read("db/schema.sql");
const [base, tail] = schema.split("-- " + name + "\n");
const migration = read("db/" + name);
const user = "00000000-0000-4000-8000-000000000031";
const sermon = "00000000-0000-4000-8000-000000000042";
const path = kind => sermon + "/1/" + kind + ".pdf";

test("only current ready originals are visible, scoped by live team assignments, never by profile labels", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const rows = async sql => (await db.query(sql)).rows;
  const login = "set role authenticated; set request.jwt.claim.sub='" + user + "';";
  const change = async sql => db.exec("reset role;" + sql + ";" + login);
  const insert = file => db.exec("insert into storage.objects(bucket_id,name) values ('sermon-originals','" + file + "')");
  const visible = async (...kinds) => {
    assert.deepEqual(await rows("select kind from public.list_sermon_pdfs() order by kind"), kinds.map(kind => ({ kind })));
    assert.deepEqual(await rows("select name from storage.objects where bucket_id='sermon-originals' order by name"), kinds.map(kind => ({ name: path(kind) })));
  };
  try {
    assert.equal(tail.split(/^-- \d{3}_/m)[0].trim(), migration.slice(migration.indexOf("-- Source files")).trim());
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated,service_role;
      create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(base);
    await db.exec(migration);
    for (const f of ["public.can_access_sermon_pdf(text,boolean)", "public.list_sermon_pdfs()"]) {
      assert.deepEqual(await rows(`select has_function_privilege('authenticated','${f}','execute') as member,
        has_function_privilege('anon','${f}','execute') as guest,has_function_privilege('service_role','${f}','execute') as server`),
        [{ member: true, guest: false, server: false }]);
    }
    assert.deepEqual(await rows("select public, file_size_limit::int as bytes, allowed_mime_types from storage.buckets where id='sermon-originals'"),
      [{ public: false, bytes: 10485760, allowed_mime_types: ["application/pdf"] }]);
    await db.exec(`insert into auth.users(id,email) values ('${user}','test@example.test');
      insert into members(name,auth_user_id) select email,id from auth.users on conflict(auth_user_id) do nothing;
      update members set status='active',role='admin';
      insert into sermon_materials(id,state,data) values ('${sermon}','draft','{"title":"Sample","date":"2027-01-03","preacher":"Speaker","manuscript":"private"}');
      ${login}`);
    await assert.rejects(insert(path("group")), /row-level security/);
    await change("update sermon_materials set state='ready'");
    for (const file of [path("other"), path("group")+".txt", sermon+"/2/group.pdf"]) await assert.rejects(insert(file), /row-level security/);
    await insert(path("group"));
    await insert(path("manuscript"));
    await visible("group","manuscript");
    await change(`update members set role='member',custom_fields='{"ministries":["순팀","예배운영팀"]}'`);
    await visible();
    await change("insert into app_private.worship_team_assignments select id,'groups' from members");
    await visible("group");
    assert.deepEqual(await rows("select * from sermon_materials"), []);
    await assert.rejects(insert(path("manuscript")), /row-level security/);
    await db.exec("delete from storage.objects where bucket_id='sermon-originals'");
    await visible("group");
    await change("insert into app_private.worship_team_assignments select id,'service' from members");
    await visible("group","manuscript");
    await change("delete from app_private.worship_team_assignments where team='groups'");
    await visible("manuscript");
    await change("update members set status='inactive'");
    await visible();
    await change("update members set status='active';delete from app_private.worship_team_assignments");
    await visible();
    await change("insert into individual_permissions(member_id,account_id,capability,status) select id,auth_user_id,'sermons','granted' from members");
    await visible("group","manuscript");
    await change("update sermon_materials set version=2");
    await visible();
    await insert(sermon+"/2/group.pdf");
    await change("update sermon_materials set state='draft'");
    await visible();
    await db.exec("reset role;set role anon");
    assert.deepEqual(await rows("select * from storage.objects"), []);
    await assert.rejects(rows("select * from public.list_sermon_pdfs()"), /permission denied/);
  } finally { await db.close(); }
});
