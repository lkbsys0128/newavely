import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const { isSunday, shiftWeek, steps, groups } = loadTsModule("../src/lib/weekly-worship.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
const id = n => "00000000-0000-4000-8000-"+ String(n).padStart(12,"0");

test("weekly worship: seven steps and local Sunday boundaries", () => {
  assert.deepEqual(steps,groups.flatMap(g=>g.rows));
  assert.equal(steps.length,7);
  assert.equal(isSunday("2026-12-20"),true);
  assert.equal(isSunday("2026-12-21"),false);
  assert.equal(isSunday("2026-02-29"),false);
  assert.equal(shiftWeek("2026-03-08",1),"2026-03-15");
  assert.equal(shiftWeek("2026-12-27",1),"2027-01-03");
});

test("weekly worship: a ministry grant reveals only preparation, not sermon or audit access",()=>{
  const links=(role,access=[])=>getVisibleNavItems(role,access).map(x=>x.href);
  for(const role of [null,"assistant","staff","welcome","member"]) assert.ok(!links(role).includes("/worship"));
  for(const role of ["owner","admin","leader"]) assert.ok(links(role).includes("/worship"));
  const delegated=links("member",["ministryLead"]);
  assert.deepEqual([...delegated.filter(link=>!links("member").includes(link))],["/worship"]);
});

test("worship: restricted weekly board, independent revisions, no lost edits or raw notes in audit",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema=read("db/schema.sql");
    assert.ok(schema.includes(read("db/084_weekly_worship.sql").trimEnd()));
    await db.exec(schema);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    for(const [n,role] of [[1,"admin"],[2,"leader"],[3,"member"],[4,"member"],[5,"owner"]]){
      await db.exec(`insert into auth.users(id) values('${id(n)}');
        insert into public.members(id,auth_user_id,name,role,status)
        values('${id(n+100)}','${id(n)}','Person ${n}','${role}','active')`);
    }
    const login=n=>db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}'`);
    const week=async (step=null,rev=null,day="2026-12-20")=>(await db.query(
      "select public.worship_week($1,$2,$3,'done','Tester','confidential handoff') v",[day,step,rev])).rows[0].v;
    const permit=(n,op="grant",ticket=null)=>db.query(
      "select public.manage_individual_permission($1,$2,'ministryLead','member',$3)",[op,id(100+n),ticket]);
    await db.exec("set role anon");
    await assert.rejects(week(),/permission denied/);
    await login(3);
    await assert.rejects(week(),/forbidden/);
    await assert.rejects(permit(4),/access_denied/);
    await login(2);
    assert.equal((await week()).editor,false);
    await assert.rejects(week("music",0),/forbidden/);
    await login(1);
    assert.equal((await week()).editor,true);
    await permit(3);
    await permit(4);
    await login(3);
    await assert.rejects(db.query("select * from app_private.worship_tasks"),/permission denied/);
    assert.equal((await week("music",0)).tasks.music.revision,1);
    await login(4);
    assert.equal((await week("sermon",0)).tasks.music.assignee,"Tester");
    await assert.rejects(week("music",0),/changed/);
    assert.equal((await week("music",1)).tasks.music.who,"Person 4");
    await assert.rejects(week("music",1),/changed/);
    await assert.rejects(week("music",0,"2026-12-21"),/invalid_day/);
    assert.deepEqual((await week(null,null,"2026-12-27")).tasks,{});
    await db.exec("reset role");
    const ticket=(await db.query("select id from public.individual_permissions where member_id=$1",[id(104)])).rows[0].id;
    const entries=(await db.query("select * from public.audit_logs where action='worship.update'")).rows;
    assert.equal(entries.length,3);
    assert.doesNotMatch(JSON.stringify(entries),/confidential handoff/);
    await login(5);
    await permit(4,"revoke",ticket);
    await login(4);
    await assert.rejects(week("music",2),/forbidden/);
  } finally { await db.close(); }
});
