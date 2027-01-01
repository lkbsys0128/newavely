import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import https from "node:https";
import test from "node:test";
import url from "node:url";
import vm from "node:vm";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("web push preserves the endpoint path and query without deprecated URL parsing", async t => {
  // Exercise the installed transport, but never open a socket or use a real subscription.
  const vapidDetails = { ...generateVAPIDKeys(), subject: "https://example.test" };
  const keys = { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url") };
  const path = "/send/test:123%2B456?source=test&v=1";
  const request = t.mock.method(https, "request", (options, respond) => {
    const req = new EventEmitter();
    req.write = body => assert.ok(body.length);
    req.end = () => {
      const res = Object.assign(new EventEmitter(), { statusCode: 201, headers: {} });
      respond(res);
      res.emit("end");
    };
    return req;
  });
  const legacy = t.mock.method(url, "parse", () => assert.fail("unexpected url.parse()"));
  const result = await sendNotification({ endpoint: "https://push.invalid" + path, keys },
    JSON.stringify({ kind: "group", locale: "ko", tag: "fixture" }),
    { vapidDetails, TTL: 300, timeout: 5000 });
  assert.equal(result.statusCode, 201);
  assert.equal(legacy.mock.callCount(), 0);
  assert.equal(request.mock.callCount(), 1);
  const [options] = request.mock.calls[0].arguments;
  assert.equal(options.hostname, "push.invalid");
  assert.equal(options.path, path);
  assert.equal(options.timeout, 5000);
  assert.equal(Number(options.headers.TTL), 300);
});

test("push delivery rechecks recipients, preferences, sessions, leases and expiry", { timeout: 90000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const [before, body] = read("db/schema.sql").split("-- Web Push devices and delivery");
    const migration = read("db/142_web_push.sql");
    assert.ok(body.trimStart().startsWith(migration.split("end $newavely_once$;")[1].trim()));
    await db.exec(before);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[]);");
    await db.exec(migration);
    await db.query("insert into supabase_migrations.schema_migrations values('20261230100000','142_web_push',array[$1])",[migration]);
    await assert.rejects(db.exec(migration),/NEWAVELY_MIGRATION_ALREADY_APPLIED/);
    const [admin, member, other, pending] = Array.from({length:4}, () => crypto.randomUUID());
    for (const [i, id] of [admin,member,other,pending].entries()) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into auth.sessions values($1,$1,null)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,["운영자","김테스트","이테스트","등록전"][i],i ? "member" : "admin",i===3 ? "new" : "active"]);
    }
    const call = async (sql, args=[]) => (await db.query("select "+sql+" as value",args)).rows[0].value;
    const device = (id, action="enable", endpoint=id, session=id) =>
      call("web_push_device($1,$2,$3,$4,'{}','ko',false,false)",[id,session,action,endpoint]);
    const claim = () => call("web_push_claim()");
    const finish = (jobs, result) => call("web_push_finish($1)",[JSON.stringify(jobs.map(j=>({claim:j.claim,result})))]);
    for (const role of ["anon","authenticated"]) {
      await db.exec("set role "+role);
      for (const op of [()=>device(member),claim,()=>finish([], "accepted"),()=>db.exec("select * from app_private.push_devices")])
        await assert.rejects(op(),/permission denied/);
    }
    await db.exec("set role service_role");
    assert.deepEqual(await claim(),[]);
    await assert.rejects(device(pending),/forbidden/);
    await assert.rejects(device(member,"enable",member,admin),/forbidden/);
    assert.equal((await device(member,"status")).enabled,false);
    await device(member);
    await assert.rejects(device(other,"enable",member),/device in use/);
    await device(admin);
    await device(other);
    await device(other,"settings");
    await db.exec(`reset role;
      -- PGlite can timestamp adjacent transactions in the same millisecond.
      update app_private.push_devices set created_at=now()-interval '1 minute';
      insert into groups(id,name) values ('${admin}','A');
      update members set group_id='${admin}' where id in ('${member}','${other}');
      insert into attendance_events(id,event_date,title) values('${admin}',current_date,'순모임');
      insert into app_private.gatherings(event_id,group_id,event_date,closes_at,expires_at,code_hash)
        values('${admin}','${admin}',current_date,now()+interval '1 hour',now()+interval '2 hours','x');
      insert into app_private.inbox_preferences(account_id,member_id,muted) values('${member}','${member}','{bulletin}');
      insert into bulletin(title,event_date,image_path,published) values('a','2099-01-11','',true);
      insert into prayer_meetings(event_date,entries) values('2099-01-12','[{"title":"기도","detail":"시작기도 - 김테스트"}]');
      insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
        select '${admin}','${admin}',id::text,occurred_at from app_private.inbox_events where kind='prayer';
      insert into app_private.worship_team_assignments values ('${member}','music'), ('${other}','music');
      insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo) values ('2099-01-11',1,true,'[]','private');
      insert into individual_permissions(member_id,account_id,status,capability)
        values ('${member}','${member}','pending','bulletin');
      set role service_role;`);
    const jobs = await claim();
    const kinds = id => jobs.filter(j=>j.endpoint===id).map(j=>j.kind).sort();
    assert.deepEqual(kinds(member),["group","music","prayer","prayerDuty"]);
    assert.deepEqual(kinds(admin),["bulletin","request"]);
    assert.deepEqual(kinds(other),["bulletin","prayer"]);
    assert.deepEqual(await claim(),[]);
    const accepted = jobs.filter(j=>j.kind!=="request");
    await finish(accepted,"accepted");
    await db.exec("reset role; update app_private.push_deliveries set leased_until=now(); set role service_role");
    const retry = await claim();
    assert.equal(retry.length,1);
    assert.equal(retry[0].kind,"request");
    await finish(jobs.filter(j=>j.kind==="request"),"expired");
    assert.equal((await device(admin,"status")).enabled,true);
    await finish(retry,"expired");
    assert.equal((await device(admin,"status")).enabled,false);
    await db.exec(`reset role; update app_private.worship_music_plans set ready=true, memo='same songs';
      delete from auth.sessions where id='${other}'; set role service_role`);
    assert.deepEqual(await claim(),[]);
    assert.equal((await device(member,"disable")).enabled,false);
    await db.exec("reset role");
    assert.equal(await call("(select count(*)::int from app_private.push_devices)"),0);
  } finally { await db.close(); }
});

test("worker shows generic text and opens only approved paths", async () => {
  const listeners = {};
  let shown, clicked;
  const self = {
    location: { origin: "https://example.test" },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    registration: { showNotification: (title, options) => { shown = {title,...options}; } },
    clients: { matchAll: async()=>[], openWindow: url=>{clicked=url;} },
  };
  vm.runInNewContext(read("public/push-sw.js"), { self, URL });
  assert.deepEqual(Object.keys(listeners),["push","notificationclick"]);
  let done;
  const waitUntil = promise => { done=promise; };
  listeners.push({waitUntil,data:{json:()=>({kind:"music",body:"Private",url:"https://external.invalid"})}});
  assert.doesNotMatch(JSON.stringify(shown),/Private|external/);
  listeners.notificationclick({waitUntil,notification:{...shown,close(){}}});
  await done;
  assert.equal(clicked,"https://example.test/worship/teams/music");
  listeners.notificationclick({waitUntil,notification:{data:{kind:"//external.invalid"},close(){}}});
  await done;
  assert.equal(clicked,"https://example.test/");
});

test("device and cron routes enforce origin, authenticated identity, endpoint restrictions and server-only keys", async () => {
  const pair = {publicKey:"B"+"A".repeat(86),privateKey:"x".repeat(43)};
  const env = {VERCEL_ENV:"production",CRON_SECRET:"test",SUPABASE_SERVICE_ROLE_KEY:"test",WEB_PUSH_VAPID:JSON.stringify(pair)};
  const sub = {endpoint:"https://fcm.googleapis.com/fcm/send/a:b-2",keys:{p256dh:pair.publicKey,auth:"x".repeat(22)}};
  const sent = [];
  const results = [];
  let claims = null;
  const db = {rpc:async (name, args)=>{
    if(name==="web_push_device"){
      assert.equal(args.p_account,"server");
      assert.equal(args.p_session,"session");
      return {data:{enabled:true}};
    }
    if(name==="web_push_claim") return {data:["ok","expired","busy","bad"].map(claim=>({
      ...sub,endpoint:claim==="bad"?"https://example.org/":sub.endpoint+claim,claim,locale:"ko",kind:"group",tag:"anon",
    }))};
    if(name==="web_push_finish") results.push(...args.p_results);
    return {};
  }};
  const load = appModuleLoader({globals:{process:{env},Buffer},mocks:{
    "@/lib/supabase/server":{createClient:()=>({auth:{getClaims:async()=>({data:{claims}})}})},
    "@/lib/supabase/service-role":{createServiceRoleClient:()=>db},
    "web-push":{sendNotification:async (target,payload)=>{
      sent.push(target.endpoint);
      assert.deepEqual(JSON.parse(payload),{kind:"group",locale:"ko",tag:"anon"});
      if(target.endpoint.endsWith("expired")) throw {statusCode:410};
      if(target.endpoint.endsWith("busy")) throw {statusCode:429};
    }},
  }});
  const { POST } = load("src/app/api/web-push/route.ts");
  const { GET } = load("src/app/api/cron/web-push/route.ts");
  const origin = "https://newavely.com";
  const post = (endpoint=sub.endpoint,from=origin) => {
    const body=JSON.stringify({action:"enable",account:"attacker",locale:"ko",subscription:{...sub,endpoint}});
    return POST(new Request(origin+"/api/web-push",{method:"POST",body,headers:{
      origin:from,"x-newavely":"push","content-type":"application/json","content-length":String(body.length),
    }}));
  };
  assert.equal((await post()).status,401);
  claims={sub:"server",session_id:"session"};
  assert.equal((await post(undefined,"https://other.invalid")).status,403);
  for(const url of ["http://127.0.0.1/", "https://fcm.googleapis.com@evil.test/x","https://web.push.apple.com.evil.test/ab"])
    assert.equal((await post(url)).status,400);
  assert.deepEqual(await (await post()).json(),{enabled:true,musicAvailable:false,publicKey:pair.publicKey});
  const cron = authorization=>GET(new Request(origin,{headers:{authorization}}));
  assert.equal((await cron("Bearer nope")).status,401);
  env.ROLE_LAB_ENABLED="true";
  assert.equal((await post()).status,503);
  assert.deepEqual(await (await cron("Bearer test")).json(),{enabled:false});
  assert.equal(sent.length,0);
  env.ROLE_LAB_ENABLED="false";
  assert.deepEqual(await (await cron("Bearer test")).json(),{checked:4,accepted:1,failed:1});
  assert.equal(sent.length,3);
  assert.deepEqual(results.map(r=>r.result),["accepted","expired","retry","expired"]);
});


test("device options use confirmed self assignments only when push is enabled and fail closed", async () => {
  const pair = {publicKey:"B"+"A".repeat(86),privateKey:"x".repeat(43)};
  const env = {VERCEL_ENV:"production",CRON_SECRET:"test",SUPABASE_SERVICE_ROLE_KEY:"test",WEB_PUSH_VAPID:JSON.stringify(pair)};
  const subscription = {endpoint:"https://fcm.googleapis.com/fcm/send/a:b-2",keys:{p256dh:pair.publicKey,auth:"x".repeat(22)}};
  let claims = {sub:"self-account",session_id:"self-session"};
  let device = {enabled:true,groups:true,music:false};
  let assignments = [];
  let fail = false, deviceError = false;
  let lookups = 0, deviceCalls = 0;
  const userClient = {
    auth:{getClaims:async()=>({data:{claims}})},
    rpc:(name,...args)=>{
      assert.equal(name,"worship_team_assignments");
      assert.deepEqual(args,[], "must not request another member's assignments");
      lookups++;
      return {abortSignal:async signal=>{
        assert.ok(signal);
        if(fail) throw Error("assignment lookup unavailable");
        return assignments instanceof Error ? {error:assignments,data:null} : {data:assignments,error:null};
      }};
    }
  };
  const load = appModuleLoader({globals:{process:{env},Buffer},mocks:{
    "@/lib/supabase/server":{createClient:()=>userClient},
    "@/lib/supabase/service-role":{createServiceRoleClient:()=>({rpc:async (name,args)=>{
      assert.equal(name,"web_push_device");
      assert.equal(args.p_account,"self-account");
      assert.equal(args.p_session,"self-session");
      deviceCalls++;
      if(deviceError)return {error:Error("not registered")};
      if(args.p_action==="settings") {
        assert.equal(args.p_music,false,"updating group alerts preserves hidden music preference");
        device={...device,groups:args.p_groups,music:args.p_music};
      }
      return {data:device};
    }})},
  }});
  const { POST } = load("src/app/api/web-push/route.ts");
  const send = (action="status",extra={})=>{
    const origin="https://newavely.com";
    const body=JSON.stringify({action,locale:"ko",subscription,account:"other",musicAvailable:true,...extra});
    return POST(new Request(origin+"/api/web-push",{method:"POST",headers:{
      origin,"x-newavely":"push","content-type":"application/json","content-length":String(body.length),
    },body}));
  };
  claims=null;
  assert.equal((await send()).status,401);
  assert.equal(lookups,0);
  assert.equal(deviceCalls,0);
  claims={sub:"self-account",session_id:"self-session"};
  for (const teams of [[],["welcome"],["admin"],["service","groups"],["music"],["music","service"],"music",null]) {
    assignments=teams;
    const result=await send();
    assert.equal(result.status,200);
    const body=await result.json();
    assert.equal(body.musicAvailable,Array.isArray(teams)&&teams.includes("music"));
    assert.equal(body.music,false);
    assert.equal(body.groups,true);
    assert.equal(body.publicKey,pair.publicKey);
  }
  // A removed assignment immediately hides the switch; the saved setting stays intact.
  assignments=[];
  const updated=await (await send("settings",{groups:false,music:false})).json();
  assert.equal(updated.musicAvailable,false);
  assert.equal(updated.groups,false);
  assert.equal(updated.music,false);
  // Assignment lookup failures cannot hide the common device settings or grant music access.
  assignments=Error("denied");
  assert.equal((await (await send()).json()).musicAvailable,false);
  fail=true;
  assert.equal((await (await send()).json()).musicAvailable,false);
  fail=false;
  const previous=lookups;
  device={...device,enabled:false};
  assert.equal((await (await send()).json()).musicAvailable,false);
  assert.equal(lookups,previous,"no assignment query while device push is off");
  deviceError=true;
  assert.equal((await send()).status,403);
  assert.equal(lookups,previous,"no assignment query if device authorization failed");
});

test("push topic settings render only eligible switches and preserve hidden preference", () => {
  const load=appModuleLoader({mocks:{"./language-provider":{useLanguage:()=>({t:key=>key,locale:"ko"})}}});
  const {PushTopicSettings}=load("src/components/push-settings.tsx");
  const device={publicKey:"fixture",enabled:true,groups:true,music:false,musicAvailable:false};
  const changes=[];
  const props={device,busy:false,onChange:value=>changes.push(value)};
  const render=override=>renderToStaticMarkup(createElement(PushTopicSettings,{...props,device:{...device,...override}}));
  assert.match(render({}),/pushGroup/);
  assert.doesNotMatch(render({}),/pushMusic/);
  assert.doesNotMatch(render({musicAvailable:undefined}),/pushMusic/);
  assert.doesNotMatch(render({musicAvailable:"true"}),/pushMusic/);
  assert.match(render({musicAvailable:true}),/pushMusic/);
  assert.equal(render({enabled:false,musicAvailable:true}),"");
  const ordinary=PushTopicSettings(props);
  assert.equal(ordinary.length,1);
  ordinary[0].props.children[1].props.onChange();
  assert.deepEqual({...changes[0]},{groups:false,music:false});
  const music=PushTopicSettings({...props,device:{...device,musicAvailable:true}});
  assert.equal(music.length,2);
  music[1].props.children[1].props.onChange();
  assert.deepEqual({...changes[1]},{groups:true,music:true});
});
