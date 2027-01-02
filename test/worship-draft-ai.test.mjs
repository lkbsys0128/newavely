import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {appModuleLoader} from "./helpers/load-app-module.mjs";

const day="2027-01-03";
const sermon={title:"감사",passage:"시편 100:1–5"};
const rows=[
  {phase:"start",title:"모임",body:"오늘 오후 3시 본당에 모입니다."},
  {phase:"start",title:"새가족 환영",body:"지난주 뉴웨이브에 등록하신 분들을 환영합니다.\n(김가명, 이예시)"},
  {phase:"start",title:"안내",body:"김가명과 함께 모입니다."},
  {phase:"start",title:"준비",body:"내부 메모: 비공개 회의"},
  {phase:"end",title:"생일 축하",body:"명단: 박가명"},
  {phase:"end",title:"목사님 기도",body:"[목사님 기도]"},
  {phase:"other",title:"기타 참고",body:"외부 전달 금지"},
];
const load=appModuleLoader();
const {prepareScript,reviewScriptReply,assembleScript}=load("src/lib/worship-script-ai.ts");
const {publicationIssue,greeting}=load("src/lib/worship-mc.ts");
const plan=prepareScript(day,"draft:5:v1",sermon,rows,false);
const reply={greeting:"주님께 감사하며 함께 예배해요!",warnings:[],items:plan.input.items.map(row=>({
  id:row.id,text:"오늘 오후 3시, 본당에서 함께 모이겠습니다.",warnings:[],
}))};

test("pending AI uses only eligible public-intended notices, no roster, internal note, or prayer cue",()=>{
  assert.equal(plan.input.items.length,1);
  assert.doesNotMatch(JSON.stringify(plan.input),/김가명|이예시|박가명|비공개|기도|외부 전달/);
  const result=assembleScript(plan,reviewScriptReply(plan,reply),undefined);
  assert.ok(result.text.includes(reply.items[0].text));
  assert.match(result.text,/확인 필요/);
  assert.doesNotMatch(result.text,/이예시|박가명|목사님 기도\]/);
  assert.equal(result.host.source,"draft:5:v1");
  assert.ok(publicationIssue(result.host,result.text,rows));
  assert.equal(result.host.prayer,false);
  const changed=structuredClone(reply);
  changed.items[0].text="오늘 오후 5시 본당에서 모이겠습니다.";
  const bad=assembleScript(plan,reviewScriptReply(plan,changed),undefined);
  assert.ok(bad.issues.length);
  assert.match(bad.text,/오후 3시/);
  assert.doesNotMatch(bad.text,/오후 5시/);
});


test("saved managed draft preserves source rosters privately but cannot be published as approved",()=>{
  const managed=prepareScript(day,"draft:5:v1",sermon,rows,false,true);
  assert.deepEqual(managed.input,plan.input);
  const result=assembleScript(managed,reviewScriptReply(managed,reply),undefined);
  assert.ok(result);
  assert.match(result.text,/김가명, 이예시 형제자매님들입니다/);
  assert.match(result.text,/박가명 형제자매님들입니다/);
  assert.match(result.text,/목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다/);
  assert.equal(result.host.prayer,true);
  assert.equal(publicationIssue(result.host,result.text,rows),"mcWaitReapproval");
  assert.equal(publicationIssue({...result.host,manual:true},result.text,rows),"mcWaitReapproval");
});

test("pending AI action checks identity, draft version, shared quota and post-response changes",async()=>{
  for (const scenario of ["ok","quota","revoked","approved","newSource","newScript","noAccess","anon","wrongRevision","badSermon","noSermon","partialSermon"]) {
    let providerCalls=0,claims=0,reads=0,history=0;
    const week={day,editor:true,canImport:scenario!=="noAccess",sourceRevision:5,
      advertisementsConfirmed:false,basis:{script:"v1"},materials:{managedAds:true,sheetError:true},tasks:{},
      sermonInfo:scenario==="badSermon"?{...sermon,title:"김가명 상담"}:scenario==="noSermon"?null:scenario==="partialSermon"?{...sermon,passage:""}:sermon};
    const rpc=(name,args)=>{
      if(name==="worship_week" && args.p_day!==day) {
        history++;
        assert.ok(claims);
        return {abortSignal:async()=>({data:{day:args.p_day,tasks:{script:{script:"비공개 초안",published:"1. 행사\n함께 참여해 주세요."}}}})};
      }
      if(name==="worship_week"){reads++;return {data:structuredClone(week)};}
      if(name==="read_weekly_announcements")return {data:{day,revision:2,approved:false,rows:rows.map(r=>({...r,url:"",category:""}))}};
      if(name==="claim_worship_draft_edit"){
        claims++;assert.equal(args.p_source,"draft:5:v1");assert.equal(args.p_revision,0);
        return scenario==="quota"?{error:{message:"rate_limit"}}:{data:null};
      }
      throw Error(name);
    };
    const mock=appModuleLoader({mocks:{
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:scenario==="anon"?null:{id:"editor"},supabase:{rpc}})},
      "@/lib/sermons":{upcomingSunday:()=>day},"@/lib/prayer-meetings":{seattleDate:()=>day},
      "@/lib/worship-sources":{announcements:async()=>{throw Error("unexpected sheet read");}},
      "@/lib/bulletin-generation-server":{generateWorshipScript:async(input,_retry,stage)=>{
        providerCalls++;assert.equal(stage,"draft");
        const {style,...current}=input;
        assert.match(style,/해요체/);
        assert.deepEqual(JSON.parse(JSON.stringify(current)),JSON.parse(JSON.stringify(prepareScript(day,"draft:5:v1",week.sermonInfo,rows,false,true).input)));
        assert.doesNotMatch(JSON.stringify(input),/private draft|김가명|이예시|박가명|비공개|목사님 기도/);
        if(scenario==="revoked")week.editor=false;
        if(scenario==="approved")week.advertisementsConfirmed=true;
        if(scenario==="newSource")week.sourceRevision++;
        if(scenario==="newScript")week.tasks.script={revision:1};
        return reply;
      }},
    }});
    const {preparePendingScript}=mock("src/app/worship/prepare-script.ts");
    const result=await preparePendingScript(day,"draft:5:v1","private draft",true,scenario==="wrongRevision"?2:0);
    assert.equal(history,providerCalls ? 12 : 0,scenario);
    if(["ok","noSermon","partialSermon"].includes(scenario)){
      assert.equal(result.styleWeeks,12);
      assert.ok(result.text);assert.equal(providerCalls,1);assert.equal(claims,1);assert.equal(reads,3);
      assert.match(result.text,/김가명, 이예시 형제자매님들입니다/);
      assert.match(result.text,/박가명 형제자매님들입니다/);
      assert.equal(result.host.source,"draft:5:v1");
      assert.equal(publicationIssue(result.host,result.text,rows),"mcWaitReapproval");
      if(scenario!=="ok"){assert.ok(result.text.includes(greeting(result.host)));assert.ok(result.text.includes(reply.items[0].text));assert.equal(result.host.greeting,"");}
    }
    else {assert.ok(result.error,scenario);if(["quota","noAccess","anon","wrongRevision","badSermon"].includes(scenario))assert.equal(providerCalls,0,scenario);}
  }
});

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
test("draft claim is authenticated-only and pins the live saved edition; approved claim shares quota", {timeout:90000}, async()=>{
  const db=new PGlite();
  const owner="00000000-0000-4000-8000-000000000001",member="00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const [schema,body]=read("db/schema.sql").split("-- 159_worship_draft_ai.sql\n");
    const migration=read("db/159_worship_draft_ai.sql");
    assert.equal(body.split(/^-- \d{3}_\w+\.sql$/m)[0].trim(),migration.split("end $newavely_once$;")[1].trim());
    await db.exec(schema);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[]);");
    await db.exec(migration);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    for(const [id,role] of [[owner,"owner"],[member,"member"]]){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into public.members(id,auth_user_id,name,role,status) values($1,$1,'Fixture',$2,'active')",[id,role]);
    }
    const value=async(sql,args=[]) => (await db.query(sql,args)).rows[0].v;
    const sunday=await value("select ((now() at time zone 'America/Los_Angeles')::date+7-extract(isodow from now() at time zone 'America/Los_Angeles')::int)::text v");
    const login=id=>db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
    const board=()=>value("select public.worship_week($1) v",[sunday]);
    const source=w=>"draft:"+w.sourceRevision+":"+w.basis.script;
    const claim=(s,rev=0,d=sunday)=>db.query("select public.claim_worship_draft_edit($1,$2,$3)",[d,s,rev]);
    for(const role of ["anon","authenticated","service_role"]) assert.equal(await value("select has_function_privilege($1,'public.claim_worship_draft_edit(date,text,integer)','execute') v",[role]),role==="authenticated");
    await login(owner);
    await assert.rejects(claim(source(await board())),/forbidden/);
    const draftRows=[{phase:"start",category:"",title:"모임",body:"오늘 오후 3시에 모입니다.",url:""}];
    const edit=(action,revision)=>value("select public.manage_weekly_announcements($1,$2,$3,$4,$5) v",
      [sunday,action,revision,action==="save"?"app":null,action==="save"?JSON.stringify(draftRows):null]);
    await edit("save",0);
    const saved=await board(),savedSource=source(saved);
    await login(member);await assert.rejects(claim(savedSource),/forbidden/);
    await login(owner);
    await assert.rejects(claim("draft:0:bad"),/forbidden/);
    await assert.rejects(claim(savedSource,1),/forbidden/);
    await assert.rejects(claim(savedSource,0,"2000-01-02"),/forbidden/);
    await assert.rejects(db.query("select public.claim_worship_edit($1,$2)",[sunday,saved.basis.script]),/forbidden/);
    for(let i=0;i<12;i++)await claim(savedSource);
    await assert.rejects(claim(savedSource),/rate_limit/);
    await edit("approve",1);
    const approved=await board();
    await assert.rejects(claim(source(approved)),/forbidden/);
    await assert.rejects(db.query("select public.claim_worship_edit($1,$2)",[sunday,approved.basis.script]),/rate_limit/);
    await db.exec("reset role");
    const audit=await db.query("select action,metadata from public.audit_logs where action='worship.ai.request'");
    assert.equal(audit.rows.length,12);
    assert.doesNotMatch(JSON.stringify(audit.rows),/Fixture|모임|오후/);
  }finally{await db.close();}
});
