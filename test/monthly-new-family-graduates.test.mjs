import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const file = "153_monthly_new_family_graduates.sql";
const body = read("db/" + file).slice(migrationGuard(file).length);
const actorSql = read("db/109_worship_team_assignments.sql");
const permissionsSql = read("db/123_owner_announcement_approval.sql");
const weeklySql = read("db/113_pastoral_announcements.sql");

test("graduation month has one source of truth, guarded writes and name-only open-week import", async () => {
  assert.ok(read("db/schema.sql").includes(body.trimEnd()));
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema app_private;
      grant usage on schema app_private to anon, authenticated, service_role;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table public.members(id uuid primary key, auth_user_id uuid, role text, status text);
      create table public.deleted_auth_users(auth_user_id uuid);
      create table public.new_family_applicants(id uuid primary key,name text,status text,email text);
      create table public.test_permissions(member_id uuid, capability text);
      create function public.my_individual_permissions() returns text[] language sql stable security definer as
        $$ select coalesce(array_agg(capability),'{}') from public.test_permissions p join public.members m on m.id=p.member_id where m.auth_user_id=auth.uid() $$;
      create table app_private.worship_team_assignments(member_id uuid,team text);
      create table app_private.announcement_weeks(sunday date,revision integer,source text,rows jsonb,digest text);
      create table app_private.announcement_approvals(sunday date,revision integer,approved_at timestamptz);
      create table app_private.worship_early_openings(sunday date);
      create table public.audit_logs(action text, before_data jsonb, after_data jsonb, metadata jsonb);
      create function public.record_audit_log(a text,t text,i uuid,b jsonb,n jsonb,m jsonb) returns void language sql as
        $$ insert into public.audit_logs values (a,b,n,m) $$;
      `);
    await db.exec(actorSql.slice(actorSql.indexOf("create function app_private.worship_assignment_actor"), actorSql.indexOf("create function public.worship_team_assignments")));
    await db.exec(permissionsSql);
    await db.exec(weeklySql.slice(weeklySql.indexOf("create function public.read_weekly_announcements"), weeklySql.indexOf("-- Legacy music/slide checks")));
    await db.exec(body);
    await db.exec(`
      insert into public.members values
        ('${id(1)}','${id(1)}','welcome','active'),
        ('${id(2)}','${id(2)}','admin','active'),
        ('${id(3)}','${id(3)}','member','active'),
        ('${id(4)}','${id(4)}','welcome','new'),
        ('${id(5)}','${id(5)}','member','care'),
        ('${id(6)}','${id(6)}','member','active'),
        ('${id(7)}','${id(7)}','leader','active'),
        ('${id(8)}','${id(8)}','owner','active'),
        ('${id(9)}','${id(9)}','welcome','active');
      insert into public.deleted_auth_users values ('${id(9)}');
      insert into public.test_permissions values ('${id(5)}','newFamily'),('${id(6)}','ministryLead');
      insert into public.new_family_applicants values
        ('${id(20)}','가나다','week_3','one@example.invalid'),
        ('${id(21)}','라마바','completed','two@example.invalid'),
        ('${id(22)}','미선택','new','private@example.invalid');
      `);
    const {day, month, other, past} = (await db.query(`
      with current_day as (select (now() at time zone 'America/Los_Angeles')::date d),
      sunday as (select d+(7-extract(isodow from d)::integer) d from current_day)
      select d::text as "day",date_trunc('month',d)::date::text as "month",
      (date_trunc('month',d)+interval '1 month')::date::text as "other",(d-7)::text as "past" from sunday
    `)).rows[0];
    const auth = async (n, role="authenticated") => db.exec(`reset role; set role ${role}; set request.jwt.claim.sub='${id(n)}';`);
    const call = async (query, params) => (await db.query(query, params)).rows[0].result;
    const list = (m=month) => call("select public.read_new_family_graduation_month($1) result", [m]);
    const save = (ids, revision=0, m=month) => call("select public.save_new_family_graduation_month($1,$2,$3::uuid[]) result", [m,revision,ids]);
    const ads = (d=day) => call("select public.read_announcement_graduates($1) result",[d]);
    for (const role of ["anon", "service_role"]) {
      await auth(1,role);
      await assert.rejects(list(), /permission denied/);
      await assert.rejects(save([id(20)]), /permission denied/);
      await assert.rejects(ads(), /permission denied/);
    }
    for (const n of [3,4,6,7,9]) {
      await auth(n); await assert.rejects(list(), /forbidden/); await assert.rejects(save([id(20)]), /forbidden/);
    }
    await auth(1);
    assert.deepEqual((await list()).ids, []);
    await assert.rejects(save([id(99)]), /invalid/);
    await assert.rejects(save([id(20),id(20)]), /invalid/);
    await assert.rejects(save([id(20)],0,day === month ? month.slice(0,8)+"02" : day), /invalid/);
    assert.deepEqual((await save([id(21),id(20)])).ids,[id(20),id(21)]);
    await assert.rejects(save([id(22)]), /changed/);
    await assert.rejects(save([id(20)],0,other), /already assigned/);
    assert.equal((await list(other)).elsewhere[id(20)],month.slice(0,7));
    await assert.rejects(ads(), /forbidden/);
    await assert.rejects(db.query("select * from app_private.new_family_graduates"), /permission denied/);
    await auth(5);
    assert.equal((await list()).revision,1);
    assert.equal((await save([id(20),id(21)],1)).revision,1);
    await auth(2);
    assert.deepEqual(await ads(), {month:month.slice(0,7),names:["가나다","라마바"]});
    await assert.rejects(ads(past), /forbidden/);
    await auth(6); assert.deepEqual((await ads()).names,["가나다","라마바"]);
    await auth(7); await assert.rejects(ads(), /forbidden/);
    await auth(8);
    assert.deepEqual((await save([id(20)],1)).ids,[id(20)]);
    assert.deepEqual((await ads()).names,["가나다"]);
    assert.deepEqual((await save([id(21)],0,other)).ids,[id(21)]);
    assert.deepEqual((await save([],2)).ids,[]);
    assert.deepEqual((await ads()).names,[]);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select status from public.new_family_applicants order by id")).rows.map(x=>x.status),
      ["week_3","completed","new"]);
    assert.equal((await db.query("select count(*)::int n from public.audit_logs")).rows[0].n,4);
  } finally { await db.close(); }
});

test("announcement imports only update the draft's roster line and use Seattle month boundaries", () => {
  const {currentGraduationMonth,isGraduationTitle,withGraduationNames} = loadTsModule("../src/lib/new-family-graduates.ts");
  assert.equal(currentGraduationMonth(new Date("2027-01-01T07:59:00Z")),"2026-12");
  assert.equal(currentGraduationMonth(new Date("2027-01-01T08:00:00Z")),"2027-01");
  const row={title:"",body:"",phase:"start",category:"",url:""};
  assert.deepEqual({...withGraduationNames(row,["가나다","라마바"])},{...row,title:"새가족 수료",phase:"end",body:"새가족 수료자: 가나다, 라마바"});
  const old={...row,title:"12월 새가족 수료",phase:"start",body:"예배 후 축하합니다.\n명단: 이전 이름\n장소: 본당"};
  assert.equal(isGraduationTitle(old.title),true);
  assert.equal(isGraduationTitle("일대일 수료"),false);
  assert.deepEqual({...withGraduationNames(old,["가나다"])},{...old,body:"예배 후 축하합니다.\n새가족 수료자: 가나다\n장소: 본당"});
  assert.deepEqual({...withGraduationNames({...old,piano:true,playback:true},["가나다"])},{...old,piano:true,playback:true,body:"예배 후 축하합니다.\n새가족 수료자: 가나다\n장소: 본당"});
  assert.equal(withGraduationNames({...old,body:"예배 후 축하합니다.\n(라마바, 사아자)"},["가나다"]).body,
    "예배 후 축하합니다.\n새가족 수료자: 가나다");
});
