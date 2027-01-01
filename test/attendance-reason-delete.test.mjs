import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const file = "143_attendance_reason_delete.sql";
const migration = read("db/" + file);
const visibilityFile = "146_staff_attendance_delete_visibility.sql";
const visibility = read("db/" + visibilityFile);
const assistantFile = "148_assistant_attendance_delete.sql";
const assistantMigration = read("db/" + assistantFile);
const schema = read("db/schema.sql");

test("attendance RPCs enforce scope, preserve paired records and audit atomically without client writes", {timeout:90000}, async () => {
  const db = new PGlite();
  const [a,b,admin,staff,assistant,student,other,worship,group,next] = Array.from({length:10},()=>crypto.randomUUID());
  const as = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  const reason = (target,events,note="test",start=null,end=null) =>
    db.query("select public.save_attendance_reason($1,$2::uuid[],$3,$4,$5)",[target,events,note,start,end]);
  const remove = event => db.query("select public.delete_attendance_session($1)",[event]);
  const visible = async event => (await db.query("select public.staff_can_delete_attendance_session($1) as ok",[event])).rows[0].ok;
  try {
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
    await db.transaction(tx=>tx.exec(migration));
    assert.ok(schema.includes(visibility.slice(migrationGuard(visibilityFile).length).trim()));
    await db.transaction(tx=>tx.exec(visibility));
    assert.ok(schema.includes(assistantMigration.slice(migrationGuard(assistantFile).length).trim()));
    await db.transaction(tx=>tx.exec(assistantMigration));
    await db.query("insert into groups(id,name) values ($1,'A'),($2,'B')",[a,b]);
    for (const [id,role,gid] of [[admin,"admin",a],[staff,"staff",a],[assistant,"assistant",a],[student,"member",a],[other,"member",b]]) {
      await db.query("insert into auth.users(id) values ($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status,group_id) values ($1,$1,$2,$3,'active',$4)",[id,role,role,gid]);
    }
    await db.query(`insert into attendance_events(id,title,event_date,created_by_member_id) values
      ($1,'주일 예배','2026-12-06',$4),($2,'순모임','2026-12-06',$4),($3,'순모임','2026-12-13',$4)`,[worship,group,next,staff]);
    await db.exec("revoke insert,update,delete on attendance_records,attendance_events from authenticated");
    for (const fn of ["save_attendance_reason(uuid,uuid[],text,date,date)","delete_attendance_session(uuid)","staff_can_delete_attendance_session(uuid)"]) {
      for (const role of ["anon","authenticated","service_role"]) {
        assert.equal((await db.query("select has_function_privilege($1::name,$2::text,'execute') as ok",[role,fn])).rows[0].ok,role==="authenticated");
      }
    }
    await as(student);
    assert.equal(await visible(worship),false);
    await assert.rejects(reason(student,[group]),/attendance_denied/);
    await assert.rejects(remove(group),/attendance_denied/);
    for (const id of [staff,assistant]) {
      await as(id);
      assert.equal(await visible(worship),id===staff);
      await assert.rejects(reason(other,[group]),/attendance_denied/);
      await reason(student,[group],"first");
      await reason(student,[group,next],"edited","2026-12-06","2026-12-13");
      await assert.rejects(reason(student,[group,worship],"bad","2026-12-06","2026-12-13"),/invalid_attendance/);
      await assert.rejects(reason(student,[next],"bad","2026-12-06","2026-12-06"),/invalid_attendance/);
    }
    await assert.rejects(remove(group),/attendance_denied/);
    await as(staff);
    assert.equal(await visible(worship),true);
    assert.equal(await visible(group),true);
    assert.equal(await visible(crypto.randomUUID()),false);
    await db.exec("reset role");
    await db.query("update attendance_events set created_by_member_id=$1 where id=$2",[admin,group]);
    await as(staff);
    assert.equal(await visible(worship),false);
    await assert.rejects(remove(worship),/attendance_denied/);
    await db.exec("reset role");
    await db.query("update attendance_events set created_by_member_id=$1 where id=$2",[staff,group]);
    await as(admin);
    await reason(other,[worship],"other");
    await as(staff);
    assert.equal(await visible(group),false);
    assert.equal(await visible(worship),false);
    assert.equal(await visible(next),true);
    await assert.rejects(remove(group),/attendance_denied/);
    await db.exec("reset role");
    const records=async()=> (await db.query("select status,note from attendance_records order by note")).rows;
    const expected=["edited","edited","other"].map(note=>({status:"excused",note}));
    assert.deepEqual(await records(),expected);
    await db.exec("create schema role_lab_sync; create table role_lab_sync.applied(version int)");
    await as(staff);
    assert.equal(await visible(next),false);
    await db.exec("reset role; update members set custom_fields=jsonb_build_object('role_lab',true) where role='staff'");
    await as(staff);
    assert.equal(await visible(next),false);
    await db.exec("reset role; update members set custom_fields=jsonb_build_object('role_lab',true) where role='member'");
    await as(staff);
    assert.equal(await visible(next),true);
    await as(admin);
    await assert.rejects(reason(student,[group]),/attendance_denied/);
    await assert.rejects(remove(group),/attendance_denied/);
    await db.exec(`reset role; drop table role_lab_sync.applied;
      alter table audit_logs add constraint fail_audit check (false) not valid;`);
    await as(admin);
    await assert.rejects(reason(other,[worship],"rollback"),/fail_audit/);
    await assert.rejects(remove(worship),/fail_audit/);
    await db.exec("reset role; alter table audit_logs drop constraint fail_audit");
    assert.deepEqual(await records(),expected);
    await db.query(`insert into app_private.gatherings(event_id,group_id,event_date,closes_at,expires_at,code_hash)
      values($1,$2,'2026-12-06',now(),now()+interval '7 days','test')`,[group,a]);
    await as(admin);
    await assert.rejects(remove(worship),/attendance_linked_gathering/);
    await db.exec("reset role; delete from app_private.gatherings");
    await as(admin);
    await remove(worship);
    await assert.rejects(remove(group),/invalid_attendance/);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select id from attendance_events")).rows,[{id:next}]);
    assert.deepEqual(await records(),expected.slice(0,1));
    assert.equal((await db.query("select count(*)::int n from audit_logs where action='attendance.reason.update'")).rows[0].n,7);
    assert.equal((await db.query("select metadata from audit_logs where action='attendance_event.delete'")).rows[0].metadata.deletedEventIds.length,2);
    await db.query(`insert into app_private.gatherings(event_id,group_id,event_date,closes_at,expires_at,code_hash)
      values($1,$2,'2026-12-13',now(),now()+interval '7 days','test')`,[next,a]);
    await as(staff);
    assert.equal(await visible(next),false);
    await assert.rejects(remove(next),/attendance_linked_gathering/);
    await db.exec("reset role; delete from app_private.gatherings");
    await as(staff);
    assert.equal(await visible(next),true);
    await remove(next);
    assert.equal(await visible(next),false);

    // Exercise real creation, without giving the assistant general delete rights.
    // The invoker RPC needs INSERT + RLS; the earlier deletion fixture revoked INSERT too.
    await db.exec("reset role; grant insert on attendance_events to authenticated");
    const provision = () => db.query("select ensure_attendance_events('2026-12-27',array['주일 예배','순모임'],false)");
    await as(assistant);
    await assert.rejects(provision(), /creation is not permitted/);
    await as(admin);
    await db.query("select manage_individual_permission('grant',$1,'attendanceManage','assistant')",[assistant]);
    await as(assistant);
    await provision();
    await db.exec("reset role; revoke insert on attendance_events from authenticated");
    const owned = (await db.query("select id from attendance_events where created_by_member_id=$1 and event_date='2026-12-27'",[assistant])).rows;
    assert.equal(owned.length,2);
    const [{id:first},{id:second}] = owned;
    await as(assistant);
    await reason(student,[first],"own");
    assert.equal(await visible(first),true);
    await as(staff);
    assert.equal(await visible(first),false);
    await assert.rejects(remove(first),/attendance_denied/);
    await as(admin);
    await reason(other,[second],"late update");
    await as(assistant);
    await assert.rejects(remove(first),/attendance_denied/);
    assert.equal(await visible(first),false);
    await db.exec("reset role");
    await db.query("delete from attendance_records where event_id=$1",[second]);
    await db.query("update attendance_events set created_by_member_id=$1 where id=$2",[staff,second]);
    await as(assistant);
    assert.equal(await visible(first),false);
    await assert.rejects(remove(first),/attendance_denied/);
    await db.exec("reset role");
    await db.query("update attendance_events set created_by_member_id=$1 where id=$2",[assistant,second]);
    await db.query(`insert into app_private.gatherings(event_id,group_id,event_date,closes_at,expires_at,code_hash)
      values($1,$2,'2026-12-27',now(),now()+interval '7 days','test')`,[second,a]);
    await as(assistant);
    assert.equal(await visible(first),false);
    await assert.rejects(remove(first),/attendance_linked_gathering/);
    await db.exec("reset role; delete from app_private.gatherings; create table role_lab_sync.applied(version int)");
    await as(assistant);
    assert.equal(await visible(first),false);
    await assert.rejects(remove(first),/attendance_denied/);
    await db.exec("reset role; update members set custom_fields=jsonb_build_object('role_lab',true) where role='assistant'");
    await as(assistant);
    assert.equal(await visible(second),true);
    await remove(second);
    await db.exec("reset role");
    assert.equal((await db.query("select id from attendance_events")).rows.length,0);
    assert.equal((await db.query("select id from audit_logs where actor_member_id=$1 and action='attendance_event.delete'",[assistant])).rows.length,1);
  } finally { await db.close(); }
});
