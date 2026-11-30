import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const sql = readFileSync(new URL("../db/063_atomic_attendance.sql", import.meta.url), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("atomic attendance enforces roles, group scope, reason preservation and audit rollback", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon;
      create type attendance_status as enum ('present','absent','excused');
      create table members(id uuid primary key, auth_user_id uuid, role text, status text, group_id uuid);
      create table groups(id uuid primary key, leader_member_id uuid);
      create table deleted_auth_users(auth_user_id uuid primary key);
      create table attendance_events(id uuid primary key, event_date date, title text);
      create table attendance_records(id uuid primary key default gen_random_uuid(), member_id uuid references members(id),
        event_id uuid references attendance_events(id), status attendance_status, note text, excuse_start_date date,
        excuse_end_date date, checked_by_member_id uuid, checked_at timestamptz, unique(event_id, member_id));
      create table test_audit(before_data jsonb, after_data jsonb);
      create function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) returns uuid language plpgsql security definer as $$
        begin
          if current_setting('test.fail_audit', true) = 'yes' then raise exception 'audit failed'; end if;
          if current_setting('test.fail_second', true) = 'yes' and $5->>'event_id' = '${id(21)}' then raise exception 'second audit failed'; end if;
          insert into test_audit values($4,$5); return $3;
        end; $$;
      create function current_member_role() returns text language sql stable security definer as $$
        select role from members where auth_user_id = auth.uid() and status in ('active','care') $$;
      alter table attendance_records enable row level security;
      create policy read_records on attendance_records for select to authenticated using (true);
      create policy write_records on attendance_records for all to authenticated
        using (current_member_role() in ('owner','admin','leader','staff','assistant'))
        with check (current_member_role() in ('owner','admin','leader','staff','assistant'));
      grant select on members, groups, deleted_auth_users, attendance_events to authenticated;
      grant select, insert, update on attendance_records to authenticated;
      insert into members values ('${id(1)}','${id(1)}','admin','active','${id(10)}'),
        ('${id(2)}','${id(2)}','member','active','${id(10)}'), ('${id(3)}','${id(3)}','member','active','${id(11)}');
      insert into groups values ('${id(10)}',null),('${id(11)}',null);
      insert into attendance_events values ('${id(20)}','2026-11-29','주일 예배'),
        ('${id(21)}','2026-11-29','순모임'),('${id(22)}','2026-11-22','순모임');
    `);
    await db.exec(sql);
    const actor = async (role, status = "active") => {
      await db.exec("reset role");
      await db.query("update members set role=$1,status=$2 where id=$3", [role,status,id(1)]);
      await db.query("select set_config('test.uid',$1,false)", [id(1)]);
      await db.exec("set role authenticated");
    };
    const run = (target = id(2), events = [id(20),id(21)], present = true) =>
      db.query("select set_member_attendance($1,$2::uuid[],$3)",[target,events,present]);
    for (const role of ["owner","admin","leader","staff","assistant","welcome","member"]) {
      await actor(role);
      if (["welcome","member"].includes(role)) await assert.rejects(run(), /권한/);
      else await run();
    }
    for (const status of ["new","inactive"]) { await actor("admin",status); await assert.rejects(run(), /권한/); }
    await actor("admin","care"); await run();
    for (const role of ["staff","assistant"]) {
      await actor(role); await assert.rejects(run(id(3)), /본인 순/); await run(id(1));
    }
    await db.exec("reset role");
    await db.query("update groups set leader_member_id=$1 where id=$2",[id(1),id(11)]);
    await actor("staff"); await run(id(3));
    await actor("assistant"); await assert.rejects(run(id(3)), /본인 순/);
    await actor("admin");
    await assert.rejects(run(id(2),[id(20),id(22)]), /같은 날짜/);
    await assert.rejects(run(id(2),[id(20),id(20)]), /올바르지/);
    await assert.rejects(run(id(2),[]), /올바르지/);
    await assert.rejects(run(id(2),[id(99)]), /이벤트/);
    await db.query("update attendance_records set note='travel', excuse_start_date='2026-11-29' where member_id=$1 and event_id=$2",[id(2),id(20)]);
    await run(id(2),[id(20),id(21)],false);
    const records = await db.query("select status,note from attendance_records where member_id=$1 order by event_id",[id(2)]);
    assert.equal(records.rows[0].status,"excused"); assert.equal(records.rows[0].note,"travel");
    assert.equal(records.rows[1].status,"absent");
    await db.exec("reset role");
    const count = (await db.query("select count(*)::int n from test_audit")).rows[0].n;
    await db.exec("set role authenticated");
    await db.query("select set_config('test.fail_audit','yes',false)");
    await assert.rejects(run(), /audit failed/);
    await assert.rejects(run(id(3),[id(22)]), /audit failed/);
    assert.equal((await db.query("select status from attendance_records where member_id=$1 and event_id=$2",[id(2),id(20)])).rows[0].status,"excused");
    assert.equal((await db.query("select count(*)::int n from attendance_records where event_id=$1",[id(22)])).rows[0].n,0);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from test_audit")).rows[0].n,count);
    await db.query("select set_config('test.fail_audit','no',false)");
    await db.query("select set_config('test.fail_second','yes',false)");
    await db.exec("set role authenticated");
    await assert.rejects(run(), /second audit failed/);
    assert.equal((await db.query("select status from attendance_records where member_id=$1 and event_id=$2",[id(2),id(20)])).rows[0].status,"excused");
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from test_audit")).rows[0].n,count);
    await db.query("select set_config('test.fail_second','no',false)");
    await db.query("insert into deleted_auth_users values ($1)",[id(1)]);
    await actor("admin"); await assert.rejects(run(), /권한/);
    await db.exec("set role anon"); await assert.rejects(run(), /permission denied/);
    assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url),"utf8").includes(sql.trim()));
  } finally { await db.close(); }
});
