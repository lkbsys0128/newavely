import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { expectsAttendance, attendanceExpectationExceptions } = load("src/lib/member-participation.ts");
const { memberAttendanceRates } = load("src/lib/member-attendance-rates.ts");
const { buildAttendanceFollowup, makeAttendanceFollowupUnits } = load("src/lib/attendance-followup.ts");
const { personalAttendanceDays } = load("src/lib/personal-attendance.ts");
const { buildGlobalAppStats, buildOperationsOverview } = load("src/lib/app-page-data.ts");
const { scopeMembersForRole } = load("src/lib/member-visibility.ts");
const events = ["2026-12-06","2026-12-13","2026-12-20","2026-12-27","2027-01-03"].map((eventDate,i)=>({ id: "e"+i, eventDate, title:"주일 예배" }));
const group = {id:"g",name:"Group",leaderMemberId:"owner"};
const member = {id:"a",name:"a",displayName:"a",role:"member",status:"active",email:"",groupId:"g",groupName:"Group",customFields:{},careFollowups:[],
  attendanceHistory:[{eventId:"e1",eventDate:events[1].eventDate,title:"주일 예배",status:"present"},{eventId:"e3",eventDate:events[3].eventDate,title:"주일 예배",status:"present"}],
  participationHistory:[{revision:2,kind:"seasonal",effectiveFrom:"2026-12-15",seasonStart:"2026-12-20",seasonEnd:"2026-12-27"},
    {revision:1,kind:"occasional",effectiveFrom:"2026-12-10",seasonStart:null,seasonEnd:null}]};
test("season boundaries include both dates; visits outside season count only as actual visits",()=>{
  assert.deepEqual(events.map(e=>expectsAttendance(member,e.eventDate)),[true,false,true,true,false]);
  const rate=memberAttendanceRates(member,events,"","2027-01-03")[0];
  assert.equal(rate.total,3);assert.equal(rate.present,1);assert.equal(rate.rate,33);
  const statuses=personalAttendanceDays(member,events,"","2027-01-03").map(day=>day.status);
  assert.deepEqual(Array.from(statuses),["not-expected","present","absent","present","absent"]);
  const [row]=buildAttendanceFollowup([member],makeAttendanceFollowupUnits(events));
  assert.equal(row.total,3);assert.equal(row.absent,2);
  const [statsOld, statsVisit] = ["e0","e1"].map(id=>buildGlobalAppStats([member],[group],events,id).attendance);
  assert.equal(statsOld.activeMemberCount,1);
  assert.equal(statsVisit.activeMemberCount,0);
  assert.equal(statsVisit.actualPresentCount,1);
  assert.equal(statsVisit.currentPresentCount,0);
  assert.equal(statsVisit.groupAttendanceStats[0].presentCount,0);
  assert.equal(statsVisit.groupAttendanceStats[0].actualPresentCount,1);
  assert.equal(statsVisit.groupAttendanceStats[0].registeredCount,1);
  assert.equal(statsVisit.dailyTotals.find(d=>d.date==="2026-12-13").youth,1);
  assert.equal(statsVisit.aggregateGroupStats.find(s=>s.id==="g" && s.eventType==="all").possibleCount,3);
});
test("delegated check-in gets historic date exceptions without exposing unselected future plans",()=>{
  const dateList = [...events.map(e=>e.eventDate),events[1].eventDate];
  const exceptions = attendanceExpectationExceptions(member,dateList,"2026-12-27","2026-12-27");
  assert.deepEqual(Array.from(exceptions),["2026-12-13"]);
  const masked = {...member,participationHistory:undefined,participationNotExpectedDates:exceptions};
  assert.equal(memberAttendanceRates(masked,events,"","2026-12-27")[0].total,3);
  assert.equal(buildAttendanceFollowup([masked],makeAttendanceFollowupUnits(events.slice(0,4)))[0].total,3);
  assert.deepEqual(Array.from(attendanceExpectationExceptions(member,dateList,"2026-12-27","2027-01-03")),["2026-12-13","2027-01-03"]);
});
test("shared zero-expectation group rate stays unavailable even when the directory is masked",()=>{
  const optional={...member,participationHistory:[{revision:3,kind:"away",effectiveFrom:"2026-12-01",seasonStart:null,seasonEnd:null}]};
  const globalStats=buildGlobalAppStats([optional],[group],events,"e0");
  const summary=buildOperationsOverview({currentMemberId:"staff",user:{name:"staff",role:"staff"},members:[{...optional,attendanceHistoryHidden:true,participationHistory:undefined}],groups:[group],attendanceEvents:events,globalStats});
  assert.equal(summary.summaries[0].averageWorshipRate,null);
  assert.equal(summary.summaries[0].latestWorshipRate,null);
});
test("directory masking never transports other members' participation history",()=>{
  const result=scopeMembersForRole({role:"member",currentMemberId:"not-a",groups:[group],members:[member]});
  assert.equal(result[0].participationHistory,undefined);
  assert.equal(result[0].participationNotExpectedDates,undefined);
});
const migration=readFileSync(new URL("../db/151_member_participation.sql",import.meta.url),"utf8");
test("new schema and migration share the same participation DDL",()=>{
  assert.ok(readFileSync(new URL("../db/schema.sql",import.meta.url),"utf8").includes(migration.slice(migration.indexOf("-- Participation is independent"))));
});
test("SQL: revision conflict, effective dates, RLS, scoped writes and audit are enforced",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema app_private; create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text,name text,statements text[]);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      grant usage on schema auth,app_private to authenticated;
      create table public.members(id uuid primary key,auth_user_id uuid,role text,status text,group_id uuid,custom_fields jsonb not null default '{}');
      create table public.deleted_auth_users(auth_user_id uuid primary key);
      create table public.groups(id uuid primary key,leader_member_id uuid);
      create table public.audit_logs(actor_member_id uuid,actor_auth_user_id uuid,action text,target_table text,target_id uuid,before_data jsonb,after_data jsonb);
    `);
    const [owner,staff,assistant,target,other,pending,deleted,g,h]=Array.from({length:9},()=>crypto.randomUUID());
    for(const [id,role,status,group] of [[owner,"owner","active",g],[staff,"staff","active",g],[assistant,"assistant","active",g],[target,"member","active",g],[other,"member","active",h],[pending,"admin","new",g],[deleted,"admin","active",g]]) {
      await db.query("insert into members(id,auth_user_id,role,status,group_id) values($1,$1,$2,$3,$4)",[id,role,status,group]);
    }
    await db.query("insert into deleted_auth_users values($1)",[deleted]);
    await db.exec(migration);
    const login=async(id,role="authenticated")=>{await db.exec("reset role; set role "+role);await db.query("select set_config('test.uid',$1,false)",[id]);};
    const save=(id,kind="away",rev=null,start=null,end=null)=>db.query("select save_member_participation($1,$2,$3,$4,$5)",[id,kind,start,end,rev]);
    const denied=cb=>assert.rejects(cb,{code:"42501"});
    await login(staff); await save(target);
    const first=await db.query("select revision,effective_from::text from member_participation_history");
    const rev=first.rows[0].revision, today=first.rows[0].effective_from;
    await assert.rejects(()=>save(target,"regular"),{code:"40001"});
    await assert.rejects(()=>save(target,"seasonal",rev,"2000-01-01",today),/invalid_participation/);
    await denied(()=>save(other));
    await denied(()=>db.query("delete from member_participation_history"));
    await login(assistant);await denied(()=>save(target,"regular",rev));
    assert.equal((await db.query("select count(*)::int n from member_participation_history")).rows[0].n,1);
    await login(other);assert.equal((await db.query("select count(*)::int n from member_participation_history")).rows[0].n,0);
    await login(target);await denied(()=>save(target,"regular",rev));
    for(const id of [pending,deleted]){await login(id);await denied(()=>save(target,"regular",rev));}
    await login(owner);await save(target,"seasonal",rev,today,today);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from member_participation_history")).rows[0].n,2);
    assert.equal((await db.query("select count(*)::int n from audit_logs")).rows[0].n,2);
    await login("", "anon");await denied(()=>save(target));
  } finally { await db.close(); }
});
