import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const preflight = read("scripts/audit/preview-schema-preflight.sql");
async function inspect(db) {
  const results = await db.exec(preflight);
  return results.find(result => result.fields.some(field => field.name === "object_name")).rows;
}
async function baseline(db, omitted = []) {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function current_member_role() returns text language sql stable as $$select null::text$$;
    create function current_member_status() returns text language sql stable as $$select null::text$$;
    create table members(id uuid,auth_user_id uuid,role text,status text);
    create table deleted_auth_users(auth_user_id uuid);
    create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$begin return; end;$$;`);
  await db.exec(read("test/sql/storage-fixture.sql"));
  for (const migration of ["050_public_bulletin", "051_bulletin_history", "065_web_bulletins", "066_global_seasonal_setting", "067_delete_bulletin", "068_sermon_materials"]) {
    if (omitted.includes(migration)) continue;
    await db.exec(read(`db/${migration}.sql`));
  }
}

test("preflight is read-only, handles missing objects, and distinguishes proposed SQL", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    const empty = await inspect(db);
    assert.equal(empty.length, 28);
    assert.ok(empty.every(check => check.present === false && check.ready === false));
    await baseline(db);
    const checks = await inspect(db);
    assert.ok(checks.filter(check => check.scope === "baseline").every(check => check.ready));
    assert.ok(checks.filter(check => check.scope === "attendance-proposal").every(check => !check.ready));
    assert.equal((await db.query("select count(*)::int as n from bulletin")).rows[0].n, 0);
    assert.equal((await db.query("select version from seasonal_settings")).rows[0].version, 1);
    assert.match(preflight, /begin read only;/);
    assert.match(preflight, /rollback;\s*$/);
    assert.doesNotMatch(preflight, /\b(?:insert into|update public|delete from|create function|alter table|grant execute)\b/i);
  } finally { await db.close(); }
});

test("authenticated page preflight checks read grants, RLS and registration boundaries", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    const tables = ["groups", "attendance_records", "care_followups", "admin_feedback_messages", "member_status_messages"];
    const checks = async () => (await inspect(db)).filter(check => check.scope === "authenticated-page");
    assert.equal((await checks()).length, 5);
    assert.ok((await checks()).every(check => !check.present && !check.ready));
    for (const table of tables) {
      await db.exec(`create table ${table}(id uuid);
        alter table ${table} enable row level security;
        create policy "registration boundary" on ${table} as restrictive using (false);`);
    }
    assert.ok((await checks()).every(check => check.present && !check.ready));
    await db.exec(`grant select on ${tables.join(",")} to authenticated;`);
    assert.ok((await checks()).every(check => check.ready));
    for (const table of tables) {
      await db.exec(`revoke select on ${table} from authenticated;`);
      assert.deepEqual((await checks()).filter(check => !check.ready).map(check => check.object_name), [`public.${table}`]);
      await db.exec(`grant select on ${table} to authenticated;`);
    }
    await db.exec(`alter table groups disable row level security;
      grant select on attendance_records to anon;
      drop policy "registration boundary" on care_followups;
      drop policy "registration boundary" on admin_feedback_messages;
      create policy "registration boundary" on admin_feedback_messages using (false);
      revoke select on member_status_messages from authenticated;`);
    assert.ok((await checks()).every(check => !check.ready));
  } finally { await db.close(); }
});

test("preflight requires schema usage separately from object privileges", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    const checks = async () => (await inspect(db)).filter(check => check.scope === "baseline");
    assert.ok((await checks()).every(check => check.ready));
    await db.exec("revoke usage on schema public from public,authenticated,anon,service_role;");
    const inaccessible = await checks();
    assert.ok(inaccessible.every(check => check.present && !check.ready));
    await db.exec("grant usage on schema public to authenticated;");
    assert.deepEqual((await checks()).filter(check => !check.ready).map(check => check.object_name), [
      "public.get_public_bulletin()", "public.get_seasonal_setting()",
    ]);
    await db.exec("grant usage on schema public to anon;");
    assert.ok((await checks()).every(check => check.ready));
  } finally { await db.close(); }
});

test("onboarding preflight detects absent RPC and anonymous execution", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    const check = async () => (await inspect(db)).find(row => row.scope === "account-onboarding");
    assert.equal((await check()).present, false);
    await db.exec(`create function get_unregistered_accounts() returns jsonb
      language sql security definer as $$select '[]'::jsonb$$;`);
    assert.equal((await check()).ready, false);
    await db.exec(`revoke all on function get_unregistered_accounts() from public;
      grant execute on function get_unregistered_accounts() to authenticated;`);
    assert.equal((await check()).ready, true);
    await db.exec("alter function get_unregistered_accounts() security invoker;");
    assert.equal((await check()).ready, false);
  } finally { await db.close(); }
});

test("attendance toggle preflight rejects partial write grants and unsafe boundaries", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    const checks = async () => (await inspect(db)).filter(check => check.scope === "attendance-toggle");
    assert.ok((await checks()).every(check => !check.present && !check.ready));
    await db.exec(`create table attendance_records(id uuid);
      alter table attendance_records enable row level security;
      create policy "registration boundary" on attendance_records as restrictive using (false);
      create function set_member_attendance(uuid,uuid[],boolean) returns void language plpgsql as $$begin return; end;$$;
      revoke all on function set_member_attendance(uuid,uuid[],boolean) from public;
      grant execute on function set_member_attendance(uuid,uuid[],boolean) to authenticated;
      grant select on attendance_records to authenticated;`);
    const write = async () => (await checks()).find(check => check.object_kind === "write-privilege");
    assert.equal((await write()).ready, false);
    await db.exec("grant insert on attendance_records to authenticated;");
    assert.equal((await write()).ready, false);
    await db.exec("grant update on attendance_records to authenticated;");
    assert.ok((await checks()).every(check => check.ready));
    for (const privilege of ["select", "insert", "update"]) {
      await db.exec(`revoke ${privilege} on attendance_records from authenticated;`);
      assert.equal((await write()).ready, false);
      await db.exec(`grant ${privilege} on attendance_records to authenticated;`);
    }
    await db.exec("grant select on attendance_records to anon;");
    assert.equal((await write()).ready, false);
    await db.exec("revoke select on attendance_records from anon; alter table attendance_records disable row level security;");
    assert.equal((await write()).ready, false);
    await db.exec('alter table attendance_records enable row level security; drop policy "registration boundary" on attendance_records;');
    assert.equal((await write()).ready, false);
    await db.exec('create policy "registration boundary" on attendance_records using (false);');
    assert.equal((await write()).ready, false);
    await db.exec("alter function set_member_attendance(uuid,uuid[],boolean) security definer;");
    assert.ok((await checks()).every(check => !check.ready));
  } finally { await db.close(); }
});

test("backfilling 066 and 067 after 068 preserves existing synthetic content", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db, ["066_global_seasonal_setting", "067_delete_bulletin"]);
    await db.exec(`insert into bulletin(title,event_date,image_path,version,content,draft_content,published)
      values('Synthetic','2026-12-06','',3,'{"sections":[]}','{"sections":[],"draft":true}',true);
      insert into sermon_materials(id,version,state,data) values('11111111-1111-4111-8111-111111111111',7,'draft','{"fixture":true}');
      insert into sermon_material_revisions(sermon_id,version,data,state) values('11111111-1111-4111-8111-111111111111',7,'{"fixture":true}','draft');
      insert into bulletin_generation_runs(id,requester,fingerprint,state,result) values('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333',repeat('a',64),'completed','{"fixture":true}');`);
    const snapshot = async () => (await db.query(`select jsonb_build_object(
      'bulletin',(select jsonb_agg(to_jsonb(b)) from bulletin b),
      'sermons',(select jsonb_agg(to_jsonb(s)) from sermon_materials s),
      'revisions',(select jsonb_agg(to_jsonb(r)) from sermon_material_revisions r),
      'runs',(select jsonb_agg(to_jsonb(g)) from bulletin_generation_runs g)) as data`)).rows[0].data;
    const before = await snapshot();
    assert.ok((await inspect(db)).filter(check => ["066", "067"].includes(check.migration)).every(check => !check.ready));
    await db.exec(read("db/066_global_seasonal_setting.sql"));
    await db.exec(read("db/067_delete_bulletin.sql"));
    assert.deepEqual(await snapshot(), before);
    assert.ok((await inspect(db)).filter(check => check.scope === "baseline").every(check => check.ready));
  } finally { await db.close(); }
});

test("preflight detects missing migrations, RLS drift, and unexpected grants", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    await db.exec("drop function delete_bulletin(date,integer); drop function save_seasonal_setting(text,integer); drop function get_seasonal_setting(); drop table seasonal_settings;");
    const missing = await inspect(db);
    assert.ok(missing.filter(check => ["066", "067"].includes(check.migration)).every(check => !check.ready && !check.present));
    await db.exec("alter table sermon_materials disable row level security; grant execute on function save_sermon_material(uuid,integer,text,jsonb) to anon; grant update on sermon_material_revisions to authenticated;");
    const drift = await inspect(db);
    for (const object of ["public.sermon_materials", "public.sermon_material_revisions", "public.save_sermon_material(uuid,integer,text,jsonb)"]) {
      const result = drift.find(check => check.object_name === object);
      assert.equal(result.present, true); assert.equal(result.ready, false);
    }
    await db.exec("alter table sermon_materials enable row level security; revoke execute on function save_sermon_material(uuid,integer,text,jsonb) from anon; revoke update on sermon_material_revisions from authenticated;");
    assert.ok((await inspect(db)).filter(check => check.migration === "068").every(check => check.ready));
  } finally { await db.close(); }
});

test("preflight checks exact RPC signature, invoker mode and service grants", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    const result = async () => (await inspect(db)).find(check => check.scope === "attendance-proposal" && check.object_kind === "function");
    await db.exec("create function ensure_attendance_events(date,text[],uuid) returns text[] language sql as $$select '{}'::text[]$$;");
    assert.equal((await result()).present, false);
    await db.exec("create function ensure_attendance_events(date,text[],boolean) returns text[] language sql security definer as $$select '{}'::text[]$$; revoke all on function ensure_attendance_events(date,text[],boolean) from public; grant execute on function ensure_attendance_events(date,text[],boolean) to authenticated;");
    assert.equal((await result()).ready, false);
    await db.exec("alter function ensure_attendance_events(date,text[],boolean) security invoker;");
    assert.equal((await result()).ready, false);
    await db.exec("grant execute on function ensure_attendance_events(date,text[],boolean) to service_role;");
    assert.equal((await result()).ready, true);
    await db.exec("revoke usage on schema public from public,service_role; grant usage on schema public to authenticated,anon;");
    assert.equal((await result()).ready, false);
    await db.exec("grant usage on schema public to service_role;");
    assert.equal((await result()).ready, true);
  } finally { await db.close(); }
});

test("invoker RPC readiness includes each underlying table privilege and RLS", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await baseline(db);
    await db.exec(`create table attendance_events(id uuid); create table audit_logs(id uuid);
      alter table members enable row level security;
      alter table deleted_auth_users enable row level security;
      alter table attendance_events enable row level security;
      alter table audit_logs enable row level security;`);
    const checks = async () => (await inspect(db)).filter(check => check.object_kind === "privilege");
    assert.ok((await checks()).every(check => check.present && !check.ready));
    await db.exec(`grant select on members,deleted_auth_users to authenticated;
      grant select on attendance_events to authenticated,service_role;
      grant insert on audit_logs to service_role;`);
    assert.deepEqual((await checks()).filter(check => !check.ready).map(check => check.object_name),
      ["public.attendance_events:authenticated", "public.attendance_events:service_role"]);
    await db.exec("grant insert on attendance_events to authenticated,service_role;");
    assert.ok((await checks()).every(check => check.ready));
    await db.exec("revoke usage on schema public from public,authenticated,service_role;");
    assert.ok((await checks()).every(check => !check.ready));
    await db.exec("grant usage on schema public to authenticated,service_role;");
    assert.ok((await checks()).every(check => check.ready));
    await db.exec("revoke insert on audit_logs from service_role; alter table attendance_events disable row level security;");
    assert.equal((await checks()).filter(check => !check.ready).length, 3);
  } finally { await db.close(); }
});
