import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("weekly duties isolate dates, host publications, accounts, teams and administrative changes", {timeout:90000}, async () => {
  const db = new PGlite();
  const get = async (expr,params=[]) => (await db.query("select "+expr+" as value",params)).rows[0].value;
  const [admin, host, other, pending, owner, leader] = Array.from({length:6},()=>crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth;" +
      "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;");
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema = read("db/schema.sql"), migration=read("db/126_worship_duties.sql");
    assert.ok(schema.includes(migration));
    await db.exec(schema.slice(0,schema.indexOf(migration)));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await db.transaction(tx=>tx.exec(migration));
    for(const [i,id] of [admin,host,other,pending,owner,leader].entries()){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"Person "+i,["admin","member","member","member","owner","leader"][i],i===3?"new":"active"]);
    }
    const [prior,day,next,later]=await get("array(select (app_private.duty_sunday()+i*7)::text from generate_series(-1,2)i)");
    const assign=(member,task="script",start=day,n=1,expected=[])=>get("set_worship_duty($1,$2,$3,$4,$5)",[task,start,n,member,expected]);
    const view=(d=day,step="script")=>get("read_worship_duty($1,$2)",[d,step]);
    const roster=()=>get("worship_duty_roster()");
    for(const d of [prior,day]){
      await db.query("insert into app_private.worship_materials(sunday,revision,snapshot) values($1,1,$2)",[d,{digest:"approved"}]);
      await db.query(`insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,script,published,published_basis)
        values($1,'ads','done','','secret','approved',null,null,null),
        ($1,'script','review','','secret',null,'draft','final',md5(jsonb_build_array($1::date,null::text,'approved'::text)::text))`,[d]);
    }
    await db.exec("set role anon");
    await assert.rejects(view(),/permission denied/);
    await assert.rejects(roster(),/permission denied/);
    await login(leader);
    await assert.rejects(assign(host),/forbidden/);
    await login(admin);
    assert.equal((await get("worship_duty_roster('Person')")).length,4);
    await assert.rejects(assign(pending),/forbidden/);
    await assert.rejects(assign(owner),/forbidden/);
    await assert.rejects(assign(host,"script",prior),/invalid/);
    await assert.rejects(assign(host,"script",day,53),/invalid/);
    await assign(host,"script",day,3);
    await assign(other,"music");
    const rows=await roster();
    assert.equal(rows.length,4);
    const token=rows.find(r=>r.day===day&&r.task==="script").token;
    await assert.rejects(assign(other),/changed/);
    await login(host);
    await assert.rejects(roster(),/forbidden/);
    await assert.rejects(assign(other),/forbidden/);
    await assert.rejects(get("worship_week($1)",[day]),/forbidden/);
    await assert.rejects(get("worship_team_week($1,'service')",[day]),/forbidden/);
    await assert.rejects(get("read_worship_music_plan($1)",[day]),/forbidden/);
    await assert.rejects(get("count(*) from app_private.worship_duties"),/permission denied/);
    assert.deepEqual(await get("my_worship_access()"),{teams:[],duties:[{day,task:"script"}]});
    assert.deepEqual(await view(),{day,task:"script",assigned:[day],published:"final",history:[prior]});
    assert.equal((await view(prior)).published,"final");
    await assert.rejects(view(next),/forbidden/);
    await assert.rejects(view(later),/forbidden/);
    await assert.rejects(view(day,"music"),/forbidden/);
    await login(other);
    assert.equal((await view(day,"music")).task,"music");
    await assert.rejects(view(prior),/forbidden/);
    await assert.rejects(view(prior,"music"),/forbidden/);
    await login(owner);
    await get("set_worship_week_open($1,true)",[next]);
    await login(host);
    assert.deepEqual((await view(next)).assigned,[day,next]);
    await login(owner);
    await get("set_worship_week_open($1,false)",[next]);
    await db.exec("reset role; update app_private.worship_materials set snapshot='{}'");
    await login(host);
    assert.equal((await view()).published,null);
    assert.deepEqual((await view()).history,[]);
    await login(owner);
    await assign(other,"script",day,1,[token]);
    await assert.rejects(assign(null,"script",day,1,[token]),/changed/);
    await login(host);
    await assert.rejects(view(prior),/forbidden/);
    assert.deepEqual((await get("my_worship_access()")).duties,[]);
    await login(admin);
    const changed=(await roster()).find(r=>r.task==="script"&&r.day===day);
    await assign(null,"script",day,1,[changed.token]);
    await login(other);
    await assert.rejects(view(),/forbidden/);
    await db.exec("reset role; update public.members set status='inactive' where id='"+other+"'");
    await login(other);
    await assert.rejects(view(day,"music"),/forbidden/);
    await db.exec("reset role");
    assert.equal(Number(await get("(select count(*) from public.audit_logs where action='worship.duty')")),4);
  } finally { await db.close(); }
});

test("a restricted task reader cannot redirect server actions to arbitrary steps", async () => {
  const calls=[];
  const { readDuty, setDuty } = appModuleLoader({mocks:{
    "@/lib/supabase/request-auth": {getRequestAuth:async()=>({user:{id:"session"},supabase:{
      rpc:async (name,args)=>{calls.push([name,args]);return {data:null,error:{code:"42501"}};},
    }})},
  }})("src/app/worship/duty-actions.ts");
  assert.equal(await readDuty({day:"2027-01-03",task:"admin"}),null);
  assert.equal(await readDuty({day:"2027-01-03",task:"script",editor:true}),null);
  assert.equal(await setDuty({day:"2027-01-03",task:"script",weeks:0,member:null,expected:[]}),"wwError");
  assert.equal(calls.length,0);
  assert.equal(await readDuty({day:"2027-01-03",task:"script"}),null);
  assert.equal(calls[0][0],"read_worship_duty");
  assert.equal(await setDuty({day:"2027-01-03",task:"script",weeks:1,member:null,expected:[]}),"wwForbidden");
});
