import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const read = path => readFileSync(path,"utf8");

test("private weekly checks, seventh-day award, deletion and Sunday reset survive retries and account changes", async () => {
  const db = new PGlite();
  try {
    const filename = "170_postcard_challenge.sql";
    const schema = read("db/schema.sql");
    const sql = read("db/" + filename).slice(migrationGuard(filename).length);
    assert.ok(schema.includes(sql));
    const actor = schema.slice(schema.indexOf("create function app_private.space_actor("),schema.indexOf("create function public.my_sermon_notes("));
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema app_private; create schema auth;
      create table auth.users(id uuid primary key);
      create table public.members(id uuid primary key, auth_user_id uuid, status text, email text);
      create table public.deleted_auth_users(auth_user_id uuid);
      create table app_private.space_policy(enabled boolean);
      insert into app_private.space_policy values(true);
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('fixture.uid')::uuid $$;
      insert into auth.users values ('${id(1)}'),('${id(2)}');
      insert into public.members values ('${id(11)}','${id(1)}','active','a'),('${id(12)}','${id(2)}','care','b');
      ${actor}`);
    // Control Seattle midnight independently of the runner's timezone.
    await db.exec(sql.replaceAll("clock_timestamp()", "current_setting('fixture.clock')::timestamptz"));
    const as = async (n, clock) => db.exec(`reset role; set role authenticated;
      set fixture.uid='${id(n)}';set fixture.clock='${clock}';`);
    const call = async (statement, values) => (await db.query("select public." + statement + " v",values)).rows[0].v;
    const check = (day, done, n = 1, member = n+10, seed = null) => call("my_postcard_challenge($1,$2,$3,$4,$5)",[id(n),id(member),day,done,seed]);
    const gift = (day, stage, n = 1, done = null, seed = null) =>
      call("my_postcard_challenge($1,$2,$3,$4,$5,$6)",[id(n),id(n+10),day,done,seed,stage]);
    const note = (op,args,n=1) => call("my_postcard_notes($1,$2,$3,$4)",[id(n),id(n+10),"postcard_"+op,args]);
    const day = "2027-01-09";
    const first = "2027-01-03";
    await as(1,first+" 20:00Z");
    assert.deepEqual(await check(first,true),{error:"invalid"});
    assert.deepEqual(await check(first,true,1,11,"unknown"),{error:"invalid"});
    assert.deepEqual(await check(first,null,1,11,"star"),{error:"invalid"});
    assert.deepEqual(await check(first,true,1,11,"cherry"),{opened:0,marks:1,garden:0,stage:1,seed:"cherry"});
    assert.deepEqual(await check(first,true,1,11,"apple"),{error:"changed"});
    assert.deepEqual(await check(first,null),{opened:0,marks:1,garden:0,stage:1,seed:"cherry"});
    assert.deepEqual(await check(first,false),{opened:0,marks:0,garden:0,stage:0,seed:null});
    assert.deepEqual(await check(first,true,1,11,"star"),{opened:0,marks:1,garden:0,stage:1,seed:"star"});
    for(let i=3;i<=9;i++) {
      const current = "2027-01-0" + i;
      await as(1,current+" 20:00Z");
      const expected = {opened:0,marks:(1 << (i-2))-1,garden:Number(i===9),stage:1,seed:"star"};
      assert.deepEqual(await check(current,true),expected);
      assert.deepEqual(await check(current,true),expected);
    }
    assert.deepEqual(await check(day,false),{opened:0,marks:63,garden:0,stage:1,seed:"star"});
    assert.deepEqual(await check(day,true),{opened:0,marks:127,garden:1,stage:1,seed:"star"});
    assert.deepEqual(await check("2027-01-08",true),{error:"changed"});
    const draft = { day, topic:"word", body:"private text" };
    assert.deepEqual(await note("save",draft),{saved:true});
    assert.deepEqual(await note("save",{...draft,body:"replacement"}),{saved:false});
    const items = (await note("list",{day})).items;
    assert.equal(items.length,1);
    assert.equal(items[0].body,draft.body);
    await assert.rejects(db.exec("select * from app_private.postcard_notes"),/permission denied/);
    await as(2,day+" 20:00Z");
    await assert.rejects(check(day,null,1),/unavailable/);
    await assert.rejects(check(day,true,2,11),/unavailable/);
    await assert.rejects(note("list",{day}),/unavailable/);
    assert.deepEqual(await check(day,null,2),{opened:0,marks:0,garden:0,stage:0,seed:null});
    assert.deepEqual(await note("list",{day},2),{items:[]});
    await note("delete",{day,id:items[0].id},2);
    await as(1,"2027-01-10 07:59:59Z");
    assert.deepEqual((await note("list",{day})).items,items);
    await note("delete",{day,id:items[0].id});
    assert.deepEqual(await note("list",{day}),{items:[]});
    await note("save",draft);
    await as(1,"2027-01-10 08:00:00Z");
    const sunday = "2027-01-10";
    assert.deepEqual(await note("list",{day:sunday}),{items:[]});
    assert.deepEqual(await check(sunday,null),{opened:0,marks:0,garden:1,stage:1,seed:"star"});
    assert.deepEqual(await check(sunday,true),{opened:0,marks:1,garden:1,stage:2,seed:"star"});
    await note("save",{...draft,day:sunday});
    await db.exec("reset role;" + sql.split("$reset$")[1].replaceAll("now()", "current_setting('fixture.clock')::timestamptz"));
    assert.equal((await db.query("select day::text from app_private.postcard_notes")).rows[0].day,sunday);
    assert.equal((await db.query("select count(*)::int n from app_private.postcard_notes")).rows[0].n,1);
    await as(1,"2027-01-10 08:01:00Z");
    assert.deepEqual(await check(sunday,null),{opened:0,marks:1,garden:1,stage:2,seed:"star"});
    // One step per participating week, even after a break, DST and 25 weeks.
    assert.deepEqual(await check(sunday,false),{opened:0,marks:0,garden:1,stage:1,seed:"star"});
    assert.deepEqual(await check(sunday,true),{opened:0,marks:1,garden:1,stage:2,seed:"star"});
    for (const stage of [0,1,5,6,25,30]) assert.deepEqual(await gift(sunday,stage),{error:"invalid"});
    await assert.rejects(gift(sunday,5,2),/unavailable/);
    let opened=0;
    for (let stage=3;stage<=26;stage++) {
      const date=new Date(Date.UTC(2027,0,3+stage*7)).toISOString().slice(0,10);
      await as(1,date+" 19:00Z");
      const previous={opened,marks:0,garden:1,stage:stage-1,seed:"star"};
      assert.deepEqual(await check(date,null),previous);
      const earned={opened,marks:1,garden:1,stage:Math.min(stage,25),seed:"star"};
      assert.deepEqual(await check(date,true),earned);
      assert.deepEqual(await check(date,true),earned);
      assert.deepEqual(await check(date,false),previous);
      assert.deepEqual(await check(date,true),earned);
      if (stage % 5 === 0) {
        assert.deepEqual(await gift(date,stage,1,false),{error:"invalid"});
        assert.deepEqual(await gift(date,stage,1,null,"apple"),{error:"invalid"});
        assert.deepEqual(await check(date,null),earned);
        opened |= 1 << (stage/5-1);
        assert.deepEqual(await gift(date,stage),{...earned,opened});
        assert.deepEqual(await gift(date,stage),{...earned,opened});
        assert.deepEqual(await check(date,false),{...previous,opened});
        assert.deepEqual(await gift(date,stage),{...previous,opened});
        assert.deepEqual(await check(date,true),{...earned,opened});
      }
    }
    assert.equal(opened,31);
    await db.exec("reset role;" + sql.split("$reset$")[1].replaceAll("now()", "'2028-01-02 20:00Z'::timestamptz"));
    await as(1,"2028-01-02 20:00Z");
    assert.deepEqual(await check("2028-01-02",null),{marks:0,opened:31,seed:"star",stage:25,garden:1});
    for(const role of ["anon","service_role"]) {
      await db.exec("reset role; set role "+role);
      await assert.rejects(check(sunday,null),/permission denied/);
      await assert.rejects(note("list",{day:sunday}),/permission denied/);
    }
  } finally { await db.close(); }
});

test("the member endpoint never accepts draft fields on daily checks or impersonation on private notes", async () => {
  const calls = [];
  const actor = {account:id(1),member:id(11)};
  const load = appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async (name,args)=>{
      calls.push([name,args]); return {data:{ok:true}};
    }}})},
    "@/lib/supabase/member-space":{spaceEnabled:true,readViewer:async()=>actor},
    "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
  }});
  const {POST} = load("src/app/api/member-space/route.ts");
  const day="2027-01-09";
  const send=(op,args,account=actor.account)=>POST(new Request("https://app.test/api/member-space",{
    method:"POST",headers:{"content-type":"application/json","x-newavely":"member"},
    body:JSON.stringify({...actor,account,op:"postcard_"+op,args}),
  }));
  for (const [op,args,user] of [["challenge",{day,done:true,topic:"prayer"}],["challenge",{day,done:1}],
    ["gift",{day,gift:6}],["gift",{day,gift:"5"}],["gift",{day,gift:5,seed:"star"}],
    ["gift",{day,gift:5,done:true}],["gift",{day,gift:5,opened:31}],["gift",{day,gift:25},id(2)],
    ["challenge",{day,done:true,seed:"other"}],["challenge",{day,done:false,seed:"apple"}],
    ["challenge",{day,done:null,seed:"star"}],["challenge",{day,done:true,seed:["apple"]}],
    ["save",{day,topic:"word",body:"text",name:"not allowed"}],["save",{day,topic:"word",body:" "}],
    ["save",{day,topic:"unknown",body:"x"}],["list",{day},id(2)],["delete",{day,id:"invalid"}]]) {
    assert.equal((await send(op,args,user)).status,403);
  }
  assert.equal(calls.length,0);
  for(const [op,args] of [["challenge",{day,done:null}],["challenge",{day,done:true,seed:"apple"}],["gift",{day,gift:5}],["list",{day}],
    ["save",{day,topic:"word",body:"hello"}],["delete",{day,id:id(9)}]]) {
    const r=await send(op,args);
    assert.equal(r.status,200);
    assert.equal(r.headers.get("cache-control"),"private, no-store");
  }
  assert.equal(calls[1][1].p_seed,"apple");
  assert.equal(calls[2][1].p_gift,5);
  assert.equal(calls[2][1].p_done,null);
  assert.deepEqual(calls.map(([name])=>name),[...Array(3).fill("my_postcard_challenge"),...Array(3).fill("my_postcard_notes")]);
});
