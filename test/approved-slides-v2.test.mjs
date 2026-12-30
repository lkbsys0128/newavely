import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
import {createHash, randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {migrationGuard} from "../scripts/migration-guard.mjs";
import {channel,envelope,match} from "../supabase/functions/nw-ads-v2/channel.ts";
import {build,prepare} from "../supabase/functions/nw-ads-v2/plan.ts";
import {planBatch,collectFiles} from "../supabase/functions/nw-ads-v2/slide-batch.ts";
import {restoreSelection} from "../supabase/functions/nw-ads-v2/slide-history.ts";

const pv="xghrctxjtjnnhnpqvzav", prod="a".repeat(20);
function env(lane,ref){
  const obj={NW_SLIDES_LANE:lane, NW_SLIDES_ENABLED:lane,NW_SLIDES_PRODUCTION_REF:prod,
    SUPABASE_URL:"https://"+ref+".supabase.co"};
  for(const k of ["PV","PROD"]){
    obj["NW_SLIDES_"+k+"_FROM"]="sender@gmail.com";
    obj["NW_SLIDES_"+k+"_TO"]="receiver@gmail.com";
  }
  return obj;
}
const config=o=>channel(k=>o[k]);
test("two isolated Gmail envelopes reject v1, wrong project, modified or unauthenticated mail",()=>{
  const a=config(env("preview",pv)),b=config(env("production",prod));
  assert.notEqual(a.passwordKey,b.passwordKey);
  assert.equal(a.transport,"http");
  assert.throws(()=>config({...env("preview",pv),NW_SLIDES_TRANSPORT:"queue"}),/SETUP/);
  assert.throws(()=>config({...env("preview",pv),NW_SLIDES_TRANSPORT:"invalid"}),/TRANSPORT/);
  assert.equal(config({...env("preview",pv),NW_SLIDES_TRANSPORT:"queue",NW_SLIDES_QUEUE_WORKER_SECRET:"a".repeat(64)}).transport,"queue");
  assert.notEqual(a.bucket,b.bucket);
  for (const obj of [env("production",pv),env("preview",prod),env("testing",pv),
    {...env("preview",pv),NW_SLIDES_ENABLED:undefined},{...env("preview",pv),ROLE_LAB_ENABLED:"true"},
    {...env("preview",pv),NW_SLIDES_PV_TO:"a@gmail.com\r\nBcc:x"}]) assert.throws(()=>config(obj));
  for(const [own,other] of [[a,b],[b,a]]){
    const id=randomUUID(),mail=envelope(own,id);
    const event={message:"abcdef123456",from:own.sender,to:own.recipient,inbox:true,googleDkim:true,
      googleSpf:true,subject:mail.subject,plain:mail.text+"\r\n"};
    assert.equal(match(own,event),id);
    assert.equal(match(other,event),null);
    for(const change of [{plain:mail.text+"!"},{plain:envelope(own,randomUUID()).text},{inbox:false},
      {subject:mail.subject.replace("v2","v1")},{subject:"Re: "+mail.subject},{message:"ABCD12345678"},
      {from:own.recipient},{to:own.sender},{googleDkim:false},{googleSpf:false}])
      assert.equal(match(own,{...event,...change}),null);
  }
});

const migration=read("db/132_approved_slides_v2.sql","utf8");
const gatewayFilename="137_approved_slides_gateway_jwt.sql";
const gatewayMigration=read("db/"+gatewayFilename,"utf8");
const gatewayBody=gatewayMigration.split("execute $gateway_ddl$")[1].split("$gateway_ddl$;")[0];
const jwt=(patch={},header={alg:"HS256",typ:"JWT"})=>[
  Buffer.from(JSON.stringify(header)).toString("base64url"),
  Buffer.from(JSON.stringify({iss:"supabase",role:"anon",ref:pv,exp:Math.floor(Date.now()/1000)+3600,...patch})).toString("base64url"),
  "a".repeat(43)
].join(".");
const gatewayToken=jwt();
const bootstrap=read("db/schema.sql","utf8");
const date="2026-12-27", version="a".repeat(64), actor=randomUUID();
const rows=[{title:"환영",body:"함께 예배합니다",phase:"start",url:"",category:""},
  {title:"공지",body:"공지 본문",phase:"other",url:"",category:""},
  {title:"MT",body:"행사 안내",phase:"end",url:"",category:""}];
const choices=[1,40], full=build(date,1,version,rows,choices);
function plan(parent=null,positions=[1,2],carry=[]){
  return {...full,rows:positions.map((n,i)=>({...full.rows[n-1],number:i+1})),
    bundle:{parent,positions,carry,choices}};
}
const digest=s=>createHash("sha256").update(s).digest("hex");
const msg="ab1234567890";
const fixture=`
create role anon; create role authenticated; create role service_role bypassrls;
create schema app_private; create schema extensions;
create table public.members(id uuid,auth_user_id uuid,role text,status text,custom_fields jsonb);
create table public.deleted_auth_users(auth_user_id uuid);
create table app_private.worship_team_assignments(member_id uuid, team text);
create table app_private.announcement_weeks(sunday date,revision int,digest text,rows jsonb,source text);
create table app_private.announcement_approvals(like app_private.announcement_weeks);
create table public.http_probe(calls int);
insert into public.http_probe values(0);
create type extensions.http_method as enum ('POST');
create type extensions.http_header as (field varchar,value varchar);
create type extensions.http_request as (method extensions.http_method,uri varchar,headers extensions.http_header[],content_type varchar,content varchar);
create function extensions.http_header(varchar,varchar) returns extensions.http_header language sql
as $$select row($1,$2)::extensions.http_header$$;
create function extensions.http(req extensions.http_request) returns table(status int) language plpgsql as $$
begin
 if req.method<>'POST' or req.uri<>'https://xghrctxjtjnnhnpqvzav.supabase.co/functions/v1/nw-ads-v2/receive' or
    req.content_type<>'application/json' or req.content::jsonb->>'lane'<>'preview' or
    req.headers is distinct from array[
      extensions.http_header('Authorization','Bearer ${gatewayToken}'),
      extensions.http_header('apikey','${gatewayToken}')] then raise exception 'wrong gateway request'; end if;
 update public.http_probe set calls=calls+1;
 return query select 202;
end $$;`;
test("132 matches bootstrap, RLS denies clients, retry, copy binding, delivery and restore preserve verified files",async t=>{
  // Newer migrations may follow 132. Check its marker and exact bytes once.
  assert.ok(bootstrap.includes("-- 132_approved_slides_v2.sql\n" + migration));
  assert.equal(bootstrap.indexOf(migration), bootstrap.lastIndexOf(migration));
  assert.ok(gatewayMigration.startsWith(migrationGuard(gatewayFilename)));
  assert.ok(bootstrap.includes("-- 137_approved_slides_gateway_jwt.sql\n"+gatewayBody));
  assert.ok(!bootstrap.includes("NEWAVELY_MIGRATION_ALREADY_APPLIED 137"));
  const db=new PGlite();
  t.after(async()=>db.close());
  const query=async(sql,...params)=>(await db.query(sql,params)).rows;
  const val=async(sql,...args)=>Object.values((await query(sql,...args))[0]??{})[0];
  await db.exec(fixture+`
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text, name text, statements text[]);
    create schema role_lab_sync;
    create table role_lab_sync.applied(version int primary key, filename text,sha256 text);
  `);
  await db.exec(migration);
  // Partial state and active v2 routes must fail closed, with no repair writes.
  await db.exec("begin; alter table nw_slides_v2.route add column callback_anon_jwt text;");
  await assert.rejects(db.exec(gatewayMigration),/NW_GATEWAY_137_CATALOG_MISMATCH/);
  await db.exec("rollback;");
  await db.exec("begin;");
  await query("insert into nw_slides_v2.route(lane,project_ref,enabled) values('preview',$1,true)",pv);
  await assert.rejects(db.exec(gatewayMigration),/NW_GATEWAY_137_ROUTE_ENABLED/);
  await db.exec("rollback;");
  await db.exec("begin;"+gatewayMigration+"commit;");
  // Simulate the real previously-installed, enabled Preview, then reconcile
  // without altering the route or replacing any routine catalog tuple.
  await query("insert into nw_slides_v2.route(lane,project_ref,enabled,callback_anon_jwt) values('preview',$1,true,$2)",pv,gatewayToken);
  const catalog=()=>query("select oid, xmin::text,proname,prosrc,proacl::text from pg_proc where pronamespace='nw_slides_v2'::regnamespace order by oid");
  const before=await catalog();
  await db.exec("begin;"+gatewayMigration+"commit;");
  assert.deepEqual(await catalog(),before);
  assert.equal(await val("select enabled and callback_anon_jwt=$1 from nw_slides_v2.route",gatewayToken),true);
  // A changed routine attribute is not an acknowledged installation.
  await db.exec("begin; alter function nw_slides_v2.deliver(text,uuid,uuid,text) stable;");
  await assert.rejects(db.exec(gatewayMigration),/NW_GATEWAY_137_CATALOG_MISMATCH/);
  await db.exec("rollback;");
  // Both independent history checks prevent duplicate execution.
  await db.exec("begin; insert into role_lab_sync.applied values(137,'137_approved_slides_gateway_jwt.sql','fixture');");
  await assert.rejects(db.exec(gatewayMigration),/NEWAVELY_MIGRATION_ALREADY_APPLIED 137/);
  await db.exec("rollback;");
  await db.exec("begin; insert into supabase_migrations.schema_migrations(version,name) values('fixture','137_approved_slides_gateway_jwt');");
  await assert.rejects(db.exec(gatewayMigration),/NEWAVELY_MIGRATION_ALREADY_APPLIED 137/);
  await db.exec("rollback;");
  await db.exec("begin;"+read("db/140_approved_slides_delivery_queue.sql","utf8")+"commit;");
  assert.equal(await val("select enabled and transport='http' and callback_anon_jwt=$1 from nw_slides_v2.route",gatewayToken),true);
  await db.exec("delete from nw_slides_v2.route;");
  const job="public.nw_slide_jobs_v2";
  const insert=async(p=plan(),who=actor,lane="preview",restore=false)=>val(`insert into ${job}
    (lane,service_day,requested_by,plan,fingerprint,stage,pub,priv,dispatch,finished_at)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    lane,date,who,JSON.stringify(p),digest(lane+date+version+p.bundle.parent),
    restore?"stored":"queued",restore?"":"public",restore?null:"private",restore?null:randomUUID(),restore?new Date():null);
  await query("insert into public.members values ($1,$1,'member','care','{}')",actor);
  await query("insert into app_private.announcement_weeks values ($1,1,$2,$3,'app')",date,version,JSON.stringify(rows));
  await db.exec("insert into app_private.announcement_approvals select * from app_private.announcement_weeks");
  await query("insert into app_private.worship_team_assignments values($1,'service')",actor);
  await t.test("default closed, explicit table and routine grants",async()=>{
    await assert.rejects(insert(),/SOURCE/);
    for(const user of ["anon","authenticated","service_role"]){
      assert.equal(await val("select has_table_privilege($1,'public.nw_slide_jobs_v2','select')",user),user==="service_role");
      assert.equal(await val("select has_table_privilege($1,'public.nw_slide_jobs_v2','delete')",user),false);
      assert.equal(await val("select bool_or(has_function_privilege($1,oid,'execute')) from pg_proc where pronamespace='nw_slides_v2'::regnamespace",user),false);
    }
    assert.equal(await val("select has_column_privilege('service_role','public.nw_slide_jobs_v2','plan','update')"),false);
    assert.equal(await val("select relrowsecurity from pg_class where oid='public.nw_slide_jobs_v2'::regclass"),true);
    await assert.rejects(query("insert into nw_slides_v2.route(lane,project_ref) values('production',$1)",pv));
    await assert.rejects(query("insert into nw_slides_v2.route(lane,project_ref,enabled) values('preview',$1,true)",pv));
    await query("insert into nw_slides_v2.route(lane,project_ref,enabled,callback_anon_jwt) values('preview',$1,true,$2)",pv,gatewayToken);
    assert.equal(await val("select nw_slides_v2.anon_jwt_valid($1,$2)",gatewayToken,pv),true);
    for(const bad of [null,"bad",jwt({role:"service_role"}),jwt({ref:prod}),jwt({iss:"other"}),
      jwt({exp:0}),jwt({exp:"999999999999"}),jwt({}, {alg:"none"}),jwt({role:null})]){
      assert.equal(await val("select nw_slides_v2.anon_jwt_valid($1,$2)",bad,pv),false);
      await query("update nw_slides_v2.route set callback_anon_jwt=$1 where singleton",bad??"invalid");
      await assert.rejects(insert(),/SOURCE/);
    }
    await query("update nw_slides_v2.route set callback_anon_jwt=$1 where singleton",gatewayToken);
  });
  await t.test("denies other project, missing permissions, tampered labels and template IDs",async()=>{
    await assert.rejects(insert(plan(),actor,"production"),/SOURCE/);
    await assert.rejects(insert(plan(),randomUUID()),/SOURCE/);
    for(const patch of [{label:"수정"},{pageId:randomUUID()},{text:""},{phase:"end"}]){
      const p=plan(); Object.assign(p.rows[0],patch);
      await assert.rejects(insert(p),/SOURCE/);
    }
  });
  const claim=(id,m=msg,l="preview")=>val("select task from nw_slides_v2.claim($1,$2,$3)",l,id,m);
  const bind=(id,c)=>val("select nw_slides_v2.bind_copy('preview',$1,$2)",id,c);
  const deliver=(id,c,packet="aaa.bbb.ccc")=>val("select nw_slides_v2.deliver('preview',$1,$2,$3)",id,c,packet);
  const stop=(id,m)=>val("select nw_slides_v2.stop_job('preview',$1,$2,'EXPORT')",id,m);
  await db.exec("set role service_role");
  const j=await insert();
  await db.exec("reset role");
  await t.test("one job per parent, uncertain send, changed approval and revoked role",async()=>{
    await assert.rejects(insert(),/STALE/);
    await assert.rejects(insert(plan(j)),/BUSY/);
    await query(`update ${job} set stage='uncertain' where id=$1`,j);
    assert.equal(await claim(j,msg,"production"),undefined);
    assert.equal(await claim(j,"BAD"),undefined);
    await db.exec("update app_private.announcement_approvals set revision=2");
    assert.equal(await claim(j),undefined);
    await db.exec("update app_private.announcement_approvals set revision=1; update public.members set status='inactive'");
    assert.equal(await claim(j),undefined);
    await db.exec("update public.members set status='active'");
    assert.equal(await claim(j),j);
    assert.equal(await claim(j),undefined);
  });
  const c=randomUUID();
  await t.test("single copy, single delivery, exact original rejected",async()=>{
    assert.equal(await bind(j,full.sourceId),null);
    assert.equal(await bind(j,c),c);
    assert.equal(await bind(j,randomUUID()),null);
    assert.equal(await deliver(j,c,"invalid"),403);
    await query("update nw_slides_v2.route set callback_anon_jwt=$1 where singleton",jwt({role:"service_role"}));
    assert.equal(await deliver(j,c),403);
    assert.equal(await val("select count(*)::int from nw_slides_v2.attempt"),0);
    assert.equal(await val("select calls from public.http_probe"),0);
    await query("update nw_slides_v2.route set callback_anon_jwt=$1 where singleton",gatewayToken);
    assert.equal(await deliver(j,c),202);
    assert.equal(await deliver(j,c),409);
    assert.equal(await stop(j,msg),null);
    assert.equal(await val("select calls from public.http_probe"),1);
  });
  const record=(id,n,page,sheetRow)=>({n,page,sheetRow,verified:true,width:1920,height:1080,bytes:100,
    sha256:digest(id+n),path:id+"/"+String(n).padStart(2,"0")+".png"});
  const finish=(id,stage,records)=>query(`update ${job} set stage=$2,records=$3 where id=$1`,id,stage,JSON.stringify(records));
  const load=id=>query(`select * from ${job} where id=$1`,id).then(r=>r[0]);
  const a=record(j,1,1,1);
  await t.test("partial failure retains file one and blocks false success",async()=>{
    await finish(j,"saving",[]);
    assert.equal((await load(j)).priv,null);
    assert.equal((await load(j)).dispatch,null);
    await assert.rejects(finish(j,"stored",[a]),/INCOMPLETE/);
    for(const patch of [{width:1},{path:"../01.png"},{verified:false},{n:0},{page:5},{bytes:0}])
      await assert.rejects(finish(j,"saving",[{...a,...patch}]),/RECORD/);
    await finish(j,"saving",[a]);
    await assert.rejects(finish(j,"saving",[]),/RECORD/);
    await finish(j,"failed",[a]);
    await assert.rejects(finish(j,"queued",[]),/STATE/);
  });
  const files=collectFiles(await load(j),prepare(rows,choices));
  const batch=planBatch("retry",choices,choices,files);
  assert.deepEqual(batch.positions,[2]);
  const p=plan(j,batch.positions,batch.carry);
  const forged=structuredClone(p); forged.bundle.carry[0].sha="0".repeat(64);
  await assert.rejects(insert(forged),/CARRY/);
  const j2=await insert(p);
  assert.equal(await claim(j2),undefined);
  assert.equal(await claim(j2,msg+"1"),j2);
  const c2=randomUUID();
  assert.equal(await bind(j2,c2),c2);
  assert.equal(await deliver(j2,c2),202);
  await finish(j2,"saving",[]);
  await finish(j2,"stored",[record(j2,1,40,3)]);
  const ok=collectFiles(await load(j2),prepare(rows,choices));
  assert.deepEqual(ok.map(f=>[f.n,f.job,f.slot]),[[1,j,1],[2,j2,1]]);
  await t.test("re-render then restore by reference, no dispatch or new upload",async()=>{
    const j3=await insert(plan(j2,[2],[ok[0]]));
    assert.equal(await claim(j3,msg+"2"),j3);
    const c3=randomUUID(); await bind(j3,c3); await deliver(j3,c3);
    await finish(j3,"saving",[]); await finish(j3,"stored",[record(j3,1,40,3)]);
    const next=restoreSelection(collectFiles(await load(j3),prepare(rows,choices)),choices,ok[1]);
    const restore=plan(j3,[2],next.carry);restore.bundle.restoredFrom=j2;
    const j4=await insert(restore,actor,"preview",true);
    assert.equal(await claim(j4,msg+"3"),undefined);
    assert.deepEqual(collectFiles(await load(j4),prepare(rows,choices)),ok);
    assert.equal(await val("select calls from public.http_probe"),3);
    const j5=await insert(plan(j4)); await claim(j5,msg+"4");
    assert.equal(await stop(j5,msg+"4"),j5);
    assert.equal(await stop(j5,msg+"4"),null);
    assert.equal((await load(j5)).priv,null);
    const j6=await insert(plan(j5));
    assert.equal(await claim(j6,msg+"5"),j6);
    const copy=randomUUID();
    await bind(j6,copy);
    await db.exec("drop function extensions.http(extensions.http_request)");
    assert.equal(await deliver(j6,copy),0);
    assert.equal(await deliver(j6,copy),409);
    assert.equal(await stop(j6,msg+"5"),null);
    assert.equal(await val("select nw_slides_v2.expire_job('preview',$1)",j6),null);
    await db.exec("update nw_slides_v2.route set enabled=false");
    await assert.rejects(insert(plan(j5)),/SOURCE/);
  });
});

test("SMTP sends one fixed envelope, no network, no resend after ambiguous DATA",async()=>{
  const {smtp}=await import("../supabase/functions/nw-ads-v2/smtp.ts");
  const envVars=env("preview",pv), route=config(envVars);
  const old=globalThis.Deno;
  let connects=0, closed=0;
  const sent=[];
  const pending=[220,250,235,250,250,354];
  globalThis.Deno={env:{get:k=>k===route.passwordKey?"A".repeat(16):undefined},
    connectTls:async({hostname,port})=>{
      connects++;assert.equal(hostname,"smtp.gmail.com");assert.equal(port,465);
      return {close(){closed++},async write(bytes){
        const str=new TextDecoder().decode(bytes);
        if(!str.startsWith("AUTH "))sent.push(str);
        return bytes.length;
      },async read(bytes){
        const code=pending.shift();
        if(!code)return null;
        const data=new TextEncoder().encode(code+" ok\r\n");bytes.set(data);return data.length;
      }};
    }};
  try{
    const id=randomUUID();
    await assert.rejects(smtp(route,id),/SMTP/);
    assert.equal(connects,1);assert.equal(closed,1);
    const body=sent.at(-1);
    assert.ok(body.includes("Subject: "+route.title+id+"\r\n"));
    assert.ok(body.endsWith("\r\n\r\n"+route.marker+id+"\r\n.\r\n"));
    await assert.rejects(smtp(route,id+"\r\nBcc: test"),/ID/);
    assert.equal(connects,1);
  } finally { if(old===undefined)delete globalThis.Deno;else globalThis.Deno=old; }
});

test("rendered worker instructions use one project and one literal lane for every operation", async()=>{
  const {execFileSync}=await import("node:child_process");
  for(const [lane,ref] of [["preview",pv],["production",prod]]){
    const vars=env(lane,ref),c=config(vars);
    const body=execFileSync(process.execPath,["scripts/render-slides-webhook.mjs"],{
      encoding:"utf8",env:{...vars,NODE_NO_WARNINGS:"1"}});
    assert.ok(body.includes(c.title+"J")&&body.includes(c.marker+"J"));
    assert.ok(body.includes(ref)&&!body.includes(ref===pv?prod:pv));
    for(const op of ["claim","bind_copy","deliver","stop_job"])
      assert.ok(body.includes("nw_slides_v2."+op+"('"+lane+"','J',"));
    assert.ok(body.includes("where lane='"+lane+"' and id='J'"));
    assert.ok(!body.includes("{{"));
  }
});

test("140 queue delivers without HTTP types, fences mail and packet, and limits the server RPC",async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const q=async(sql,...params)=>(await db.query(sql,params)).rows;
  const v=async(sql,...params)=>Object.values((await q(sql,...params))[0]??{})[0];
  // Deliberately omit every extension HTTP type, function and test probe.
  await db.exec(fixture.split("create table public.http_probe")[0]+
    "create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[]);");
  await db.exec(migration);
  await db.exec("begin;"+gatewayMigration+"commit;");
  const filename="140_approved_slides_delivery_queue.sql",sql=read("db/"+filename,"utf8");
  assert.ok(sql.startsWith(migrationGuard(filename)));
  assert.ok(bootstrap.includes(sql.slice(migrationGuard(filename).length)));
  assert.ok(!bootstrap.includes("NEWAVELY_MIGRATION_ALREADY_APPLIED 140"));
  await db.exec("begin;"+sql+"commit;");
  assert.equal(await v("select count(*)::int from nw_slides_v2.route"),0);
  assert.equal(await v("select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='extensions' and p.proname like 'http%'"),0);
  for(const role of ["anon","authenticated","service_role"]){
    for(const table of ["packet","mail_attempt"]){
      assert.equal(await v("select has_table_privilege($1,$2,'select')",role,"nw_slides_v2."+table),false);
      assert.equal(await v("select has_table_privilege($1,$2,'insert')",role,"nw_slides_v2."+table),false);
    }
    for(const rpc of ["nw_slides_v2_transport_ready(text,text)","nw_slides_v2_queue_step(text,uuid)"]){
      assert.equal(await v("select has_function_privilege($1,$2,'execute')",role,"public."+rpc),role==="service_role");
    }
    assert.equal(await v("select has_function_privilege($1,'nw_slides_v2.deliver(text,uuid,uuid,text)','execute')",role),false);
  }
  await q("insert into nw_slides_v2.route(lane,project_ref,callback_anon_jwt) values('preview',$1,$2)",pv,gatewayToken);
  assert.equal(await v("select transport from nw_slides_v2.route"),"http");
  await db.exec("update nw_slides_v2.route set transport='queue';update nw_slides_v2.route set enabled=true;");
  assert.equal(await v("select public.nw_slides_v2_transport_ready('preview','queue')"),true);
  assert.equal(await v("select public.nw_slides_v2_transport_ready('preview','http')"),false);
  await assert.rejects(db.exec("update nw_slides_v2.route set transport='http'"),/NW_SLIDES_TRANSPORT_BUSY/);
  await q("insert into public.members values ($1,$1,'member','care','{}')",actor);
  await q("insert into app_private.announcement_weeks values ($1,1,$2,$3,'app')",date,version,JSON.stringify(rows));
  await db.exec("insert into app_private.announcement_approvals select * from app_private.announcement_weeks");
  await q("insert into app_private.worship_team_assignments values($1,'service')",actor);
  const insert=async(parent=null)=>v("insert into public.nw_slide_jobs_v2(lane,service_day,requested_by,plan,fingerprint,pub,priv) values('preview',$1,$2,$3,$4,'fixture_pub','fixture_private') returning id",date,actor,JSON.stringify(plan(parent)),digest("queue"+parent));
  const step=async(id,lane="preview")=>{await db.exec("set role service_role");try{return await v("select public.nw_slides_v2_queue_step($1,$2)",lane,id)}finally{await db.exec("reset role")}};
  const j=await insert(), c=randomUUID(), missing=randomUUID();
  assert.deepEqual(await step(j,"production"),{status:"stop"});
  assert.deepEqual(await step(missing),{status:"stop"});
  assert.deepEqual(await step(j),{status:"send"});
  assert.deepEqual(await step(j),{status:"wait"});
  assert.equal(await v("select count(*)::int from nw_slides_v2.mail_attempt where job=$1",j),1);
  await q("select * from nw_slides_v2.claim('preview',$1,$2)",j,msg);
  assert.equal(await v("select nw_slides_v2.bind_copy('preview',$1,$2)",j,c),c);
  await db.exec("update nw_slides_v2.route set enabled=false");
  await assert.rejects(db.exec("update nw_slides_v2.route set transport='http'"),/NW_SLIDES_TRANSPORT_BUSY/);
  assert.deepEqual(await step(j),{status:"stop"});
  await db.exec("update nw_slides_v2.route set enabled=true");
  const deliver=(id,copy,sealed="aGVsbG8=.YWJjZA==.eHl6")=>v("select nw_slides_v2.deliver('preview',$1,$2,$3)",id,copy,sealed);
  assert.equal(await deliver(j,randomUUID()),403);
  assert.equal(await deliver(j,c,"bad"),403);
  assert.equal(await deliver(j,c),202);
  assert.equal(await deliver(j,c),409);
  assert.equal(await v("select count(*)::int from nw_slides_v2.packet where job=$1",j),1);
  await db.exec("update public.members set status='inactive'");
  assert.deepEqual(await step(j),{status:"stop"});
  assert.equal(await v("select stage from public.nw_slide_jobs_v2 where id=$1",j),"rendering");
  await db.exec("update public.members set status='care'");
  const picked=await step(j);
  assert.equal(picked.status,"save");assert.equal(picked.job.id,j);
  assert.equal(picked.job.priv,"fixture_private");
  assert.equal(picked.sealed,"aGVsbG8=.YWJjZA==.eHl6");
  assert.equal(await v("select stage='saving' and priv is null and dispatch is null from public.nw_slide_jobs_v2 where id=$1",j),true);
  assert.equal(await v("select count(*)::int from nw_slides_v2.packet where job=$1",j),0);
  assert.deepEqual(await step(j),{status:"wait"});
  assert.equal(await deliver(j,c),403);
  await q("update public.nw_slide_jobs_v2 set stage='failed',detail='FIXTURE' where id=$1",j);
  assert.deepEqual(await step(j),{status:"failed"});
  const j2=await insert(j),c2=randomUUID();
  assert.deepEqual(await step(j2),{status:"send"});
  await q("select * from nw_slides_v2.claim('preview',$1,'abcdefabcdef')",j2);
  await q("select nw_slides_v2.bind_copy('preview',$1,$2)",j2,c2);
  assert.equal(await deliver(j2,c2),202);
  await q("update public.nw_slide_jobs_v2 set stage='failed',detail='FIXTURE' where id=$1",j2);
  assert.equal(await v("select count(*)::int from nw_slides_v2.packet where job=$1",j2),0);
  assert.deepEqual(await step(j2),{status:"failed"});
  // No automatic resend or saving after approval revocation/terminal outcome.
  await db.exec("update nw_slides_v2.route set enabled=false;update nw_slides_v2.route set transport='http'");
  assert.equal(await v("select transport from nw_slides_v2.route"),"http");
  assert.deepEqual(await step(j2),{status:"stop"});
  await db.exec("insert into supabase_migrations.schema_migrations values('fixture','140_approved_slides_delivery_queue',array['fixture'])");
  await assert.rejects(db.exec("begin;"+sql+"commit;"),/NEWAVELY_MIGRATION_ALREADY_APPLIED 140/);
  await db.exec("rollback");
});
