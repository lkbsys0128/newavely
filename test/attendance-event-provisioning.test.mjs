import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { actorId, attendanceEventsFixture } from "./helpers/attendance-events-fixture.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const migration = readFileSync(new URL("../db/071_atomic_attendance_events.sql", import.meta.url), "utf8");
test("event provisioning preserves authority, idempotency, existing rows and atomic audit", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(attendanceEventsFixture);
    await db.exec(migration);
    const actor = async (role, status = "active") => {
      await db.exec("reset role");
      await db.query("update members set role=$1,status=$2", [role,status]);
      await db.query("select set_config('test.uid',$1,false)", [actorId]);
      await db.exec("set role authenticated");
    };
    const ensure = (date = "2026-12-06", titles = ["주일 예배","순모임"], empty = false) =>
      db.query("select ensure_attendance_events($1::date,$2::text[],$3) as created", [date,titles,empty]);
    for (const role of ["owner","admin","leader","staff","assistant","welcome","member"]) {
      for (const status of ["active","care","new","inactive"]) {
        await actor(role,status);
        if (["owner","admin","leader","staff"].includes(role) && ["active","care"].includes(status)) await ensure();
        else await assert.rejects(ensure(), /not permitted/);
      }
    }
    await actor("admin");
    assert.deepEqual((await ensure()).rows[0].created, []);
    assert.equal((await db.query("select count(*)::int n from attendance_events")).rows[0].n, 2);
    for (const titles of [null,[],[null],["other"],["순모임","순모임"],["순모임","주일 예배","순모임"]]) {
      await assert.rejects(ensure("2026-12-13",titles), /Invalid attendance/);
    }
    await assert.rejects(ensure(null), /Invalid attendance/);
    await assert.rejects(ensure("infinity"), /Invalid attendance/);
    await assert.rejects(ensure("2026-12-13",["순모임"],null), /Invalid attendance/);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from audit_logs")).rows[0].n, 2);
    await db.exec("insert into attendance_events(event_date,title) values('2026-12-20','주일 예배'),('2026-12-20','주일 예배')");
    await actor("staff");
    assert.deepEqual((await ensure("2026-12-20")).rows[0].created, ["순모임"]);
    assert.equal((await db.query("select count(*)::int n from attendance_events where event_date='2026-12-20'")).rows[0].n, 3);
    assert.deepEqual((await ensure("2026-05-24",["주일 예배","순모임"],true)).rows[0].created, []);
    await db.query("select set_config('test.fail_audit','yes',false)");
    await assert.rejects(ensure("2026-12-27"), /synthetic audit failure/);
    assert.equal((await db.query("select count(*)::int n from attendance_events where event_date='2026-12-27'")).rows[0].n, 0);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from audit_logs")).rows[0].n, 3);
    await db.exec("set role service_role");
    await assert.rejects(ensure("2026-12-27"), /synthetic audit failure/);
    await db.query("select set_config('test.fail_audit','no',false)");
    await ensure("2026-12-27");
    assert.equal((await db.query("select count(*)::int n from audit_logs where metadata->>'source'='scheduled_attendance'")).rows[0].n, 2);
    assert.equal((await db.query("select count(*)::int n from attendance_events where event_date='2026-12-27' and created_by_member_id is null")).rows[0].n, 2);
    await db.exec("reset role");
    await db.query("insert into deleted_auth_users values($1)", [actorId]);
    await actor("admin"); await assert.rejects(ensure(), /not permitted/);
    await db.query("select set_config('test.uid','',false)");
    await assert.rejects(ensure(), /not permitted/);
    await db.exec("set role anon"); await assert.rejects(ensure(), /permission denied/);
    await db.exec("reset role");
    await db.exec("delete from attendance_events; delete from audit_logs; set role service_role");
    assert.equal((await ensure("2026-05-24",["주일 예배","순모임"],true)).rows[0].created.length, 2);
    assert.deepEqual((await ensure("2026-05-24",["주일 예배","순모임"],true)).rows[0].created, []);
    assert.ok(readFileSync(new URL("../db/schema.sql",import.meta.url),"utf8").includes(migration.trim()));
  } finally { await db.close(); }
});

test("all app provisioning entry points share the atomic path without creator spoofing", () => {
  const read = path => readFileSync(new URL(`../${path}`,import.meta.url),"utf8");
  const data = read("src/lib/supabase/data.ts");
  const helper = data.slice(data.indexOf("export async function ensureAttendanceEvent"),data.indexOf("export function formatSupabaseError"));
  assert.doesNotMatch(helper, /\.from\(|count: "exact"|created_by_member_id:/);
  assert.match(helper, /supabase.rpc\("ensure_attendance_events"/);
  assert.match(read("src/lib/app-page-data.ts"), /page === "attendance"[^\n]*currentMember.role !== "assistant"/);
  const actions = read("src/app/actions.ts");
  const manual = actions.slice(actions.indexOf("export async function createAttendanceEvent"), actions.indexOf("export async function deleteAttendanceEvent"));
  assert.match(manual, /createAttendanceEvents\(supabase, parsed.eventDate, parsed.titles\)/);
  assert.doesNotMatch(manual, /\.insert\(|writeAuditLog\(/);
});

test("attendance reuses the list and only provisions missing Sunday events, including a concurrent cron win", async () => {
  const {getDashboardData,getLosAngelesMostRecentSunday} = appModuleLoader()("src/lib/supabase/data.ts");
  const sunday = getLosAngelesMostRecentSunday();
  const pair = ["주일 예배","순모임"].map((title,i)=>({title,id:"e"+i,event_date:sunday}));
  const older = {...pair[1],id:"past",event_date:"2001-01-07"};
  let reads, ensures, rows, readError, rpcError;
  const db = {
    from(table) {
      return {select(){return this;},order(){return this;},then(resolve,reject){
        if (table !== "attendance_events") return Promise.resolve({data:[]}).then(resolve,reject);
        reads++;
        return Promise.resolve({data:rows,error:readError}).then(resolve,reject);
      }};
    },
    async rpc(name,args) {
      assert.equal(name,"ensure_attendance_events");
      assert.equal(args.p_event_date,sunday);
      ensures++;
      rows = [...pair,older];
      return {data:[],error:rpcError};
    },
  };
  for (const [initial,enabled,expected] of [
    [[...pair,older],true,0],[[pair[0],older],true,1],[[],true,1],[[older],false,0],
  ]) {
    reads=ensures=0;
    rows=initial;
    const result=await getDashboardData(db,"past",{ensureSunday:enabled});
    assert.equal(ensures,expected);
    assert.equal(reads,1+expected);
    assert.equal(result.attendanceEventId,"past");
    assert.equal(result.attendanceEvents.length,enabled ? 3 : 1);
  }
  rows=[];
  readError=new Error("unavailable");
  await assert.rejects(getDashboardData(db,null,{ensureSunday:true}),/unavailable/);
  assert.equal(ensures,0);
  readError=null;
  rpcError=new Error("denied");
  await assert.rejects(getDashboardData(db,null,{ensureSunday:true}),/denied/);
  assert.equal(ensures,1);
});

test("automatic provisioning uses one RPC and propagates failures without an unsafe fallback", async () => {
  const { ensureAttendanceEvent, createAttendanceEvents, getLosAngelesMostRecentSunday } = appModuleLoader()("src/lib/supabase/data.ts");
  const calls = [];
  const client = { rpc: async (...args) => { calls.push(JSON.parse(JSON.stringify(args))); return { data: ["순모임"], error: null }; } };
  await ensureAttendanceEvent(client, { autoCreateSundayWorship: true, targetDate: "2026-12-06", createdByMemberId: "not-trusted" });
  assert.deepEqual(calls, [["ensure_attendance_events", { p_event_date: "2026-12-06", p_titles: ["주일 예배","순모임"], p_only_if_empty: false }]]);
  calls.length = 0;
  await ensureAttendanceEvent(client);
  assert.equal(calls[0][1].p_only_if_empty, true);
  assert.equal(calls[0][1].p_event_date, "2026-05-24");
  const failure = new Error("synthetic database unavailable");
  await assert.rejects(createAttendanceEvents({ rpc: async () => ({ error: failure }) }, "2026-12-06", ["순모임"]), error => error === failure);
  assert.equal(getLosAngelesMostRecentSunday(new Date("2026-12-07T07:59:00Z")), "2026-12-06");
  assert.equal(getLosAngelesMostRecentSunday(new Date("2026-12-06T07:59:00Z")), "2026-11-29");
});
