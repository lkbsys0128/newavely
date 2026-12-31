import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const file = "155_leader_attendance.sql";
const migration = read("db/" + file);

test("leader attendance needs no table grants and rejects out-of-scope writes", {timeout:90000}, async () => {
  const db = new PGlite();
  const [welcome,admin,owner,staff,target,ordinary,worship,group] = Array.from({length:8},()=>crypto.randomUUID());
  const as = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  const toggle = (present=true, member=target, event=worship) =>
    db.query("select public.set_leader_attendance($1,$2,$3)", [member,event,present]);
  const denied = promise => assert.rejects(promise, {code:"42501"});
  try {
    const schema = read("db/schema.sql");
    assert.ok(schema.includes(migration.slice(migrationGuard(file).length).trim()));
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(schema.slice(0,schema.indexOf(read("db/127_group_years.sql"))));
    await db.exec("revoke all on members,groups,attendance_records from authenticated,service_role");
    await db.transaction(tx=>tx.exec(migration));
    for (const role of ["anon","authenticated","service_role"]) {
      const {rows:[acl]} = await db.query(`select
        has_function_privilege($1::name,'public.set_leader_attendance(uuid,uuid,boolean)','execute') as exec,
        has_table_privilege($1::name,'members','select') or
        has_table_privilege($1::name,'attendance_records','insert,update') as raw`, [role]);
      assert.deepEqual(acl,{exec:role==="authenticated",raw:false});
    }
    for (const [id,role] of [[welcome,"welcome"],[admin,"admin"],[owner,"owner"],[staff,"staff"],[ordinary,"member"],[target,"member"]]) {
      await db.query("insert into auth.users(id) values ($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values ($1,$1,$2,$3,'active')",[id,role,role]);
    }
    await db.query(`insert into attendance_events(id,title,event_date,created_by_member_id) values
      ($1,'주일 예배','2026-12-27',$3),($2,'순모임','2026-12-27',$3)`,[worship,group,admin]);
    for (const [id,label] of [[welcome,"clergy"],[welcome,"team_leader"],[admin,"elder"],[owner,"deaconess"]]) {
      await db.exec("reset role");
      await db.query("update members set custom_fields=jsonb_build_object('community_leader_role',$1::text) where id=$2",[label,target]);
      await as(id);
      await toggle();
      await db.exec("reset role");
      assert.deepEqual((await db.query("select status,checked_by_member_id from attendance_records")).rows,
        [{status:"present",checked_by_member_id:id}]);
      await db.exec("update attendance_records set note='private reason',excuse_start_date='2026-12-27',excuse_end_date='2026-12-27'");
      await as(id);
      await toggle(false);
    }
    await denied(toggle(true,ordinary));
    await denied(toggle(true,target,group));
    await denied(toggle(null));
    for (const id of [ordinary,staff]) {
      await as(id);
      await denied(toggle());
    }
    await db.exec("reset role; update members set status='new' where role='welcome'");
    await as(welcome);
    await denied(toggle());
    await db.exec(`reset role; update members set status='care' where role='welcome';
      create schema role_lab_sync; create table role_lab_sync.applied(version int);
      update members set custom_fields=custom_fields||'{"role_lab":true,"role_lab_run":"one"}' where role='welcome'`);
    await as(welcome);
    await denied(toggle());
    await db.exec("reset role");
    await db.query(`update members set custom_fields=custom_fields||'{"role_lab":true,"role_lab_run":"one"}' where id=$1`,[target]);
    await as(welcome);
    await toggle();
    await db.exec("reset role; alter table audit_logs add constraint reject_log check(action <> 'attendance.extra_leader.toggle') not valid");
    await as(welcome);
    await assert.rejects(toggle(false),{code:"23514"});
    await db.exec("reset role");
    assert.deepEqual((await db.query("select status,note,excuse_start_date::text as start,excuse_end_date::text as stop from attendance_records")).rows,
      [{status:"present",note:"private reason",start:"2026-12-27",stop:"2026-12-27"}]);
    const audits = (await db.query("select before_data,after_data from audit_logs where action='attendance.extra_leader.toggle'")).rows;
    assert.equal(audits.length,9);
    assert.ok(!JSON.stringify(audits).includes("private reason"));
  } finally { await db.close(); }
});
