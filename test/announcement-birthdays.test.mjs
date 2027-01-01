import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

for (const install of ["fresh", "upgrade"]) {
  test(install + " DB allows only open-week editors to load active birthday names in day order", {timeout:90000}, () => checkDatabase(install));
}

async function checkDatabase(install) {
  const db = new PGlite();
  const [admin,reader,deleted] = Array.from({length:3},()=>crypto.randomUUID());
  const scalar = async (expr, args = []) => (await db.query("select " + expr + " as value", args)).rows[0].value;
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + id + "'");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const name = "165_announcement_birthdays.sql";
    const [previous, fresh] = read("db/schema.sql").split("-- " + name + "\n");
    const migration = read("db/" + name);
    assert.equal(fresh.split(/^-- \d{3}_/m)[0].trim(),migration.split("end $newavely_once$;")[1].trim());
    if (install === "fresh") {
      await db.exec(read("db/schema.sql"));
    } else {
      await db.exec(previous);
      await db.transaction(tx=>tx.exec(migration));
    }
    for (const role of ["authenticated", "anon", "service_role"]) {
      assert.equal(await scalar("has_function_privilege($1,'public.read_announcement_birthdays(date)','execute')",[role]),role==="authenticated");
    }
    for (const [id,role] of [[admin,"admin"],[reader,"leader"],[deleted,"member"]]) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into public.members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,'active')",[id,"Demo "+role,role]);
    }
    const [past,day,next]=await scalar("array(select (app_private.duty_sunday()+7*i)::text from generate_series(-1,1)i)");
    const load = date=>scalar("public.read_announcement_birthdays($1)",[date]);
    await login(reader);
    assert.equal((await scalar("public.read_weekly_announcements($1)",[day])).editor,false);
    await assert.rejects(load(day),{code:"42501"});
    await login(admin);
    await assert.rejects(load(past),{code:"42501"});
    await assert.rejects(load(next),{code:"42501"});
    await assert.rejects(load(await scalar("($1::date+1)::text",[day])),{code:"22023"});
    assert.deepEqual(await load(day),{month:day.slice(0,7),names:[]});
    await db.exec("reset role");
    await db.query("insert into app_private.worship_early_openings(sunday) values($1)",[next]);
    await db.query("insert into public.deleted_auth_users(auth_user_id) values($1)",[deleted]);
    const month = Number(next.slice(5,7));
    const birthday = "2000-"+month+"-1";
    await db.query("update public.members set custom_fields=$1 where id=$2",[{birthdate:birthday},deleted]);
    for (const [name,birthdate,status="active",email=null,test_account=false] of [
      ["김하늘","1992-"+month+"-21"],["  Lee   Joy ",birthday],["김하늘","1990-"+next.slice(5,7)+"-08"],
      ["돌봄",birthday,"care"],["비활성",birthday,"inactive"],["미승인",birthday,"new"],
      ["테스트",birthday,"active",null,true],["병합",birthday,"active","demo@merged.local"],
      ["다른달","2000-"+(month%12+1)+"-1"],["오류","2000-"+month+"-32"],["  ",birthday],
    ]) {
      await db.query("insert into public.members(name,status,email,custom_fields) values($1,$2,$3,$4)",
        [name,status,email,{birthdate,test_account}]);
    }
    await login(admin);
    assert.deepEqual(await load(next),{month:next.slice(0,7),names:["Lee Joy","김하늘","김하늘"]});
  } finally { await db.close(); }
}

test("birthday import uses the selected Sunday and rejects missing access or unexpected data", async()=>{
  const day="2027-01-03";
  const calls=[];
  let user=null;
  let response;
  const supabase={rpc:async(...args)=>{calls.push(args);return response;}};
  const load=appModuleLoader({mocks:{"@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase,user})}}});
  const {readAnnouncementBirthdays}=load("src/app/worship/announcements/birthday-action.ts");
  const readNames=async date=>structuredClone(await readAnnouncementBirthdays(date));
  assert.deepEqual(await readNames(day),{error:"adsWriteDenied"});
  user={id:"editor"};
  assert.deepEqual(await readNames("2027-01-04"),{error:"adsInvalid"});
  assert.equal(calls.length,0);
  const names=Array(105).fill("김하늘");
  response={data:{month:"2027-01",names}};
  assert.deepEqual(await readNames(day),{names});
  assert.deepEqual(structuredClone(calls),[["read_announcement_birthdays",{p_day:day}]]);
  for (const data of [{month:"2026-12",names},{month:"2027-01",names:[""]},{month:"2027-01",names,ids:[]}]) {
    response={data};
    assert.deepEqual(await readNames(day),{error:"adsOperationFailed"});
  }
  response={error:{code:"42501"}};
  assert.deepEqual(await readNames(day),{error:"adsWriteDenied"});
});

test("refresh replaces just the birthday list and retains logistics, spelling and duplicate names",()=>{
  const {isBirthdayTitle,withBirthdayNames}=appModuleLoader()("src/lib/announcement-birthdays.ts");
  const day="2027-01-03";
  for (const title of ["01월 생일 축하","이번 달 생일자","이달의 생일 축하","생일 축하"]) assert.ok(isBirthdayTitle(title,day));
  for (const title of ["11월 생일 축하","12월 생일자","생일 선물 안내"]) assert.ok(!isBirthdayTitle(title,day));
  const row={title:"",body:"",url:"https://example.org",category:"모임",phase:"end",piano:true};
  const add=body=>withBirthdayNames({...row,body},day,["김봄","김봄","Lee Joy"]);
  const expected={...row,title:"1월 생일 축하",body:"생일자: 김봄, 김봄, Lee Joy"};
  for (const body of ["","홍길동, 이한별","(김가을)","명단: 박가을",expected.body]) assert.deepEqual({...add(body)},expected);
  const edited={...row,title:"생일 축하",phase:"start",body:"축하합니다!\n생일자: 박가을\n장소: 본당"};
  assert.deepEqual({...withBirthdayNames(edited,day,["한봄"])},{...edited,body:edited.body.replace("박가을","한봄")});
});
