import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const file = "142_attendance_reason_delete.sql";
const migration = read("db/" + file);
const schema = read("db/schema.sql");

test("attendance RPCs enforce scope, preserve paired records and audit atomically without client writes", {timeout:90000}, async () => {
  const db = new PGlite();
  const [a,b,admin,staff,assistant,student,other,worship,group,next] = Array.from({length:10},()=>crypto.randomUUID());
  const as = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  const reason = (target,events,note="test",start=null,end=null) =>
    db.query("select public.save_attendance_reason($1,$2::uuid[],$3,$4,$5)",[target,events,note,start,end]);
  const remove = event => db.query("select public.delete_attendance_session($1)",[event]);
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
    await db.query("insert into groups(id,name) values ($1,'A'),($2,'B')",[a,b]);
    for (const [id,role,gid] of [[admin,"admin",a],[staff,"staff",a],[assistant,"assistant",a],[student,"member",a],[other,"member",b]]) {
      await db.query("insert into auth.users(id) values ($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status,group_id) values ($1,$1,$2,$3,'active',$4)",[id,role,role,gid]);
    }
    await db.query(`insert into attendance_events(id,title,event_date,created_by_member_id) values
      ($1,'주일 예배','2026-12-06',$4),($2,'순모임','2026-12-06',$4),($3,'순모임','2026-12-13',$4)`,[worship,group,next,staff]);
    await db.exec("revoke insert,update,delete on attendance_records,attendance_events from authenticated");
    for (const fn of ["save_attendance_reason(uuid,uuid[],text,date,date)","delete_attendance_session(uuid)"]) {
      for (const role of ["anon","authenticated","service_role"]) {
        assert.equal((await db.query("select has_function_privilege($1::name,$2::text,'execute') as ok",[role,fn])).rows[0].ok,role==="authenticated");
      }
    }
    await as(student);
    await assert.rejects(reason(student,[group]),/attendance_denied/);
    await assert.rejects(remove(group),/attendance_denied/);
    for (const id of [staff,assistant]) {
      await as(id);
      await assert.rejects(reason(other,[group]),/attendance_denied/);
      await reason(student,[group],"first");
      await reason(student,[group,next],"edited","2026-12-06","2026-12-13");
      await assert.rejects(reason(student,[group,worship],"bad","2026-12-06","2026-12-13"),/invalid_attendance/);
      await assert.rejects(reason(student,[next],"bad","2026-12-06","2026-12-06"),/invalid_attendance/);
    }
    await assert.rejects(remove(group),/attendance_denied/);
    await as(admin);
    await reason(other,[worship],"other");
    await as(staff);
    await assert.rejects(remove(group),/attendance_denied/);
    await db.exec("reset role");
    const records=async()=> (await db.query("select status,note from attendance_records order by note")).rows;
    const expected=["edited","edited","other"].map(note=>({status:"excused",note}));
    assert.deepEqual(await records(),expected);
    await db.exec("create schema role_lab_sync; create table role_lab_sync.applied(version int)");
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
  } finally { await db.close(); }
});
