import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const schema = read("db/schema.sql");
const files = ["120_api_privilege_boundaries", "121_attendance_policy_alignment", "122_public_default_privileges"];
const migrations = files.map(file => read("db/" + file + ".sql"));

test("120-122 preserve public reads and isolated writes, limit welcome attendance and harden new objects", { timeout:120000 }, async () => {
  const db = new PGlite();
  const scalar = async sql => (await db.query("select (select " + sql + ") as result")).rows[0].result;
  try {
    for (const sql of migrations) assert.ok(schema.includes(sql.trim()));
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon, authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(schema);
    await db.exec(`grant all on all tables in schema public to anon,service_role;
      grant execute on function get_public_dashboard_members() to anon,service_role;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on sequences to anon;
      alter default privileges in schema public grant execute on functions to anon,service_role;
      revoke update on members from authenticated;
      grant update(name) on members to authenticated;
      create policy lab_attendance_insert on attendance_records as restrictive for insert to authenticated with check(false);
      create policy "authorized users can manage attendance records" on attendance_records for all to authenticated using(true) with check(true);`);
    await assert.rejects(db.exec(migrations[1]), /Conflicting/);
    await db.exec(`drop policy "authorized users can manage attendance records" on attendance_records;
      create policy "authorized users can manage attendance records" on attendance_records for all to authenticated
        using(can_manage_attendance()) with check(can_manage_attendance());
      alter policy "authorized users can read attendance records" on attendance_records using(true);`);
    for (const sql of migrations) {
      await db.exec(sql);
      await db.exec(sql);
    }
    assert.equal(await scalar("count(*)::int from pg_policies where tablename='attendance_records' and policyname='lab_attendance_insert'"),1);
    assert.equal(await scalar("count(*)::int from pg_policies where tablename='attendance_records' and cmd='ALL' and permissive='PERMISSIVE'"),1);
    await db.exec(`create table fresh(id serial);
      create function fresh_rpc() returns int language sql as 'select 1';
      revoke execute on function fresh_rpc() from public;`);
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await scalar(`has_table_privilege('${role}','members','truncate,trigger,references,maintain')`),false);
      assert.equal(await scalar(`has_table_privilege('${role}','fresh','select,insert,update,delete,truncate,trigger,references,maintain')`),false);
      assert.equal(await scalar(`has_sequence_privilege('${role}','fresh_id_seq','usage,select,update')`),false);
      assert.equal(await scalar(`has_function_privilege('${role}','fresh_rpc()','execute')`),false);
      assert.equal(await scalar(`has_function_privilege('${role}','get_public_dashboard_members()','execute')`),role==="authenticated");
    }
    for (const name of ["get_latest_prayer_meeting","get_public_important_links","get_public_bulletin","get_seasonal_setting"]) {
      assert.equal(await scalar(`has_function_privilege('anon','${name}()','execute')`),true);
    }
    assert.equal(await scalar("has_column_privilege('authenticated','members','name','update')"),true);
    assert.equal(await scalar("has_column_privilege('authenticated','members','role','update')"),false);
    assert.equal(await scalar("has_table_privilege('service_role','new_family_applicants','update')"),true);
    assert.equal(await scalar("has_table_privilege('service_role','audit_logs','insert')"),true);
    assert.equal(await scalar("has_table_privilege('service_role','audit_logs','select')"),false);
    assert.equal(await scalar("has_table_privilege('anon','members','select')"),false);
    await db.exec(`insert into auth.users(id,email) values(gen_random_uuid(),'a@example.test'),(gen_random_uuid(),'b@example.test');
      insert into members(name,auth_user_id) select email,id from auth.users on conflict(auth_user_id) do nothing;
      update members set status='active',role='member';
      insert into attendance_events(event_date) values ('2026-12-27');
      insert into attendance_records(event_id,member_id) select e.id,m.id from attendance_events e cross join members m;`);
    const uid = await scalar("id from auth.users order by id limit 1");
    for (const [role, expected] of Object.entries({welcome:1,member:1,admin:2,owner:2,leader:2,staff:2,assistant:2})) {
      await db.exec(`reset role; update members set role='${role}' where auth_user_id='${uid}';
        set role authenticated; set request.jwt.claim.sub='${uid}';`);
      assert.equal(await scalar("count(*)::int from attendance_records"),expected,role);
      if (role==="welcome") {
        assert.equal(await scalar("count(*)::int from attendance_records where member_id<>current_member_id()"),0);
        await db.exec("insert into attendance_extra_counts(event_date,visitor_count) values ('2026-12-27',1)");
      }
    }
  } finally { await db.close(); }
});
