import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("MC tips isolate requests by live assignment and restrict versioned editing to administrators", {timeout:90000}, async () => {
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
    const schema = read("db/schema.sql"), migration = read("db/175_mc_tips.sql");
    const [before, after] = schema.split("-- 175_mc_tips.sql");
    assert.ok(after.trim().startsWith(migration.split("end $newavely_once$;")[1].trim()));
    await db.exec(before);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[])");
    await db.exec(migration);

    for(const [i,id] of [admin,host,other,pending,owner,leader].entries()){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"Person "+i,["admin","member","member","member","owner","leader"][i],i===3?"new":"active"]);
    }
    const day = await get("app_private.duty_sunday()::text");
    const view = () => get("worship_mc_tips($1)",[day]);
    const edit = (items,version=1) => get("worship_mc_tips($1,'edit',$2,$3)",[day,version,items]);
    const request = (message,index=0) => get("worship_mc_tips($1,'request',1,null,$2,$3)",[day,index,message]);
    const resolve = id => get("worship_mc_tips($1,'resolve',p_request=>$2)",[day,id]);
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'public.worship_mc_tips(date,text,integer,jsonb,integer,text,uuid)','execute')",[role]),role==="authenticated");
      for (const table of ["mc_tips","mc_tip_requests"])
        assert.equal(await get("has_table_privilege($1,$2,'select,insert,update,delete')",[role,"app_private."+table]),false);
    }
    await login(admin);
    await get("set_worship_duty('script',$1,1,$2,'{}')",[day,host]);
    const original = await view();
    assert.equal(original.manager,true);
    assert.equal(original.host,false);
    assert.equal(original.items.length,5);
    assert.match(JSON.stringify(original.items),/19번/);
    assert.match(JSON.stringify(original.items),/3~5초/);
    await assert.rejects(request("not assigned"),/forbidden/);
    await assert.rejects(edit([]),/invalid/);
    await assert.rejects(edit([{title:"   ",body:"test"}]),/invalid/);
    for (const id of [pending,other]) {
      await login(id);
      await assert.rejects(view(),/forbidden/);
      await assert.rejects(request("not assigned"),/forbidden/);
    }
    await login(host);
    assert.equal((await view()).host,true);
    await assert.rejects(get("worship_mc_tips($1::date+7,'request',1,null,null,'future')",[day]),/forbidden/);
    await assert.rejects(edit(original.items),/forbidden/);
    await assert.rejects(request("   "),/invalid/);
    await assert.rejects(request("x".repeat(601)),/invalid/);
    await assert.rejects(request("test",5),/invalid/);
    const sent = await request("private text");
    const id = sent.requests[0].id;
    assert.equal(sent.requests[0].topic,original.items[0].title);
    assert.deepEqual(sent.items,original.items);
    await assert.rejects(request("private text"),/duplicate/);
    await assert.rejects(resolve(id),/forbidden/);
    await login(leader);
    assert.deepEqual((await view()).requests,[]);
    await assert.rejects(edit(original.items),/forbidden/);
    await login(owner);
    assert.equal((await view()).requests[0].author,"Person 1");
    const updated = await edit([{title:"새 안내",body:"수정한 내용"}]);
    assert.equal(updated.revision,2);
    assert.equal(updated.requests[0].topic,original.items[0].title);
    await assert.rejects(edit(original.items),/changed/);
    assert.equal((await resolve(id)).requests.length,0);
    await assert.rejects(resolve(id),/changed/);
    await login(host);
    assert.equal((await view()).requests[0].resolved,true);
    assert.equal((await view()).items[0].title,"새 안내");
    await assert.rejects(request("stale"),/changed/);
    await get("worship_mc_tips($1,'request',2,null,null,'unresolved')",[day]);
    await db.exec("reset role");
    await db.query("update app_private.worship_duties set member_id=$1,account=$1 where step='script'",[other]);
    assert.equal(await get("exists(select from audit_logs where action like 'worship.mc_tips.%' and after_data::text like '%private text%')"),false);
    await login(host);
    await assert.rejects(view(),/forbidden/);
    await login(other);
    assert.deepEqual((await view()).requests,[]);
    await login(admin);
    assert.equal((await view()).requests[0].message,"unresolved");
  } finally { await db.close(); }
});

test("an MC tip action never accepts spoofed roles or requester identities",async()=>{
  const calls=[];
  const load=appModuleLoader({mocks:{"@/lib/supabase/request-auth":{getRequestAuth:async()=>({
    user:{},supabase:{rpc:async(fn,args)=>{calls.push({fn,args});return {error:{code:"42501"}};}}
  })}}});
  const {mcTipsAction}=load("src/app/worship/mc-tip-actions.ts");
  const cmd={action:"request",revision:1,index:null,message:"  수정 부탁드립니다  "};
  for (const extra of [{manager:true},{account:crypto.randomUUID()},{message:" "},{index:-1}])
    assert.equal(await mcTipsAction("2027-01-03",{...cmd,...extra}),"mcTipInvalid");
  assert.equal(calls.length,0);
  assert.equal(await mcTipsAction("2027-01-03",cmd),"wwForbidden");
  assert.equal(calls[0].args.p_message,cmd.message.trim());
});
