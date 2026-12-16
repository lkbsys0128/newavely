import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const { isSunday, shiftWeek, steps, groups } = loadTsModule("../src/lib/weekly-worship.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
const { reviewScript, applyScriptChanges } = loadTsModule("../src/lib/worship-script-review.ts");
const { matchesSunday, archiveMatches, scriptRows, draftScript, needsReview, adsConfirmed } = loadTsModule("../src/lib/worship-materials.ts");
const id = n => "00000000-0000-4000-8000-"+ String(n).padStart(12,"0");

test("weekly worship: seven steps and local Sunday boundaries", () => {
  assert.deepEqual(steps,groups.flatMap(g=>g.rows));
  assert.equal(steps.length,7);
  assert.equal(isSunday("2026-12-20"),true);
  assert.equal(isSunday("2026-12-21"),false);
  assert.equal(isSunday("2026-02-29"),false);
  assert.equal(shiftWeek("2026-03-08",1),"2026-03-15");
  assert.equal(shiftWeek("2026-12-27",1),"2027-01-03");
});

test("worship: match the exact Sunday and distinguish slide archives",()=>{
  for (const title of ["12/20","주일 12월 20일","2026-12-20 예배","261220","20261220","12202026"]) {
    assert.ok(matchesSunday(title,"2026-12-20"),title);
  }
  for (const title of ["12/200","12/21","2025-12-20","20251220","Archived"]) {
    assert.equal(matchesSunday(title,"2026-12-20"),false,title);
  }
  assert.ok(archiveMatches("말씀 슬라이드.zip".normalize("NFD"),"sermon"));
  assert.ok(archiveMatches("광고.ZIP","ads"));
  assert.equal(archiveMatches("광고.zip","sermon"),false);
  assert.equal(archiveMatches("광고.zip.exe","ads"),false);
});

test("worship: only include closing notices on the first Sunday and never include other sections",()=>{
  const rows=scriptRows(["예배 시작광고","예배 후 광고 (매월 첫째 주)","사역팀 참고"].map((name,i)=>({
    name,rows:[{title:"title"+i,body:"body"+i}]})));
  for (const locale of ["ko","en"]) {
    const first=draftScript("2027-01-03",rows,locale);
    assert.match(first,/title0/);
    assert.match(first,/body1/);
    assert.doesNotMatch(first,/title2/);
    assert.doesNotMatch(draftScript("2026-12-20",rows,locale),/title[12]/);
  }
  assert.equal(draftScript("2026-12-20",rows.slice(1),"ko"),"");
  assert.equal(draftScript("2027-01-03",rows.slice(1),"ko"),"");
  const typo=scriptRows([{name:"에배 후 광고",rows:[{title:"title1",body:"body1"}]}]);
  assert.match(draftScript("2027-01-03",[rows[0],...typo],"ko"),/body1/);
});

test("worship: keep custom host copy when selecting only a late addition",()=>{
  const original = "Welcome\n\n1. First\nPersonal wording\n\n[Closing]\n\n1. Close\nOriginal";
  const next = "Welcome\n\n1. First\nRevised\n\n2. Late item\nNew details\n\n[Closing]\n\n1. Close\nOriginal";
  const changes = reviewScript(original,next);
  assert.equal(changes.length,2);
  assert.equal(applyScriptChanges(original,[changes[1]]),original.replace("[Closing]","2. Late item\nNew details\n\n[Closing]"));
  assert.equal(applyScriptChanges(original,[changes[0]]),original.replace("Personal wording","Revised"));
  assert.equal(applyScriptChanges(original,changes),next);
  assert.equal(reviewScript(original,original).length,0);
});

test("worship: merges round trip removals, repeated titles, whitespace and reordered copy",()=>{
  for(const [before,after] of [
    ["a\n\nb\n\nc","a\n\nc"],["a\n\nb","b\n\na"],["A\n\nA\n\nB","A\n\nB"],
    ["1. Same\nA\n\n1. Same\nB","1. Same\nX\n\n1. Same\nY"],["a\n\n\n\nb  ","b\n\n"],
    ["\n".repeat(30000),"b"],["a\n\nb","A\n\nb\n\nc"],
  ]) {
    assert.equal(applyScriptChanges(before,[]),before);
    assert.equal(applyScriptChanges(before,reviewScript(before,after)),after);
  }
});

test("weekly worship: a ministry grant reveals only preparation, not sermon or audit access",()=>{
  const links=(role,access=[])=>getVisibleNavItems(role,access).map(x=>x.href);
  for(const role of [null,"assistant","staff","welcome","member"]) assert.ok(!links(role).includes("/worship"));
  for(const role of ["owner","admin","leader"]) assert.ok(links(role).includes("/worship"));
  const delegated=links("member",["ministryLead"]);
  assert.deepEqual([...delegated.filter(link=>!links("member").includes(link))],["/worship"]);
});

test("worship: restricted weekly board, independent revisions, no lost edits or raw notes in audit",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema=read("db/schema.sql");
    assert.ok(schema.includes(read("db/084_weekly_worship.sql").trimEnd()));
    await db.exec(schema);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    for(const [n,role] of [[1,"admin"],[2,"leader"],[3,"member"],[4,"member"],[5,"owner"]]){
      await db.exec(`insert into auth.users(id) values('${id(n)}');
        insert into public.members(id,auth_user_id,name,role,status)
        values('${id(n+100)}','${id(n)}','Person ${n}','${role}','active')`);
    }
    const login=n=>db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}'`);
    const week=async (step=null,rev=null,day="2026-12-20")=>(await db.query(
      "select public.worship_week($1,$2,$3,'done','Tester','confidential handoff') v",[day,step,rev])).rows[0].v;
    const permit=(n,op="grant",ticket=null)=>db.query(
      "select public.manage_individual_permission($1,$2,'ministryLead','member',$3)",[op,id(100+n),ticket]);
    await db.exec("set role anon");
    await assert.rejects(week(),/permission denied/);
    await login(3);
    await assert.rejects(week(),/forbidden/);
    await assert.rejects(permit(4),/access_denied/);
    await login(2);
    assert.equal((await week()).editor,false);
    await assert.rejects(week("music",0),/forbidden/);
    await login(1);
    assert.equal((await week()).editor,true);
    await permit(3);
    await permit(4);
    await login(3);
    await assert.rejects(db.query("select * from app_private.worship_tasks"),/permission denied/);
    assert.equal((await week("music",0)).tasks.music.revision,1);
    await login(4);
    assert.equal((await week("sermon",0)).tasks.music.assignee,"Tester");
    await assert.rejects(week("music",0),/changed/);
    assert.equal((await week("music",1)).tasks.music.who,"Person 4");
    await assert.rejects(week("music",1),/changed/);
    await assert.rejects(week("music",0,"2026-12-21"),/invalid_day/);
    assert.deepEqual((await week(null,null,"2026-12-27")).tasks,{});
    await db.exec("reset role");
    const ticket=(await db.query("select id from public.individual_permissions where member_id=$1",[id(104)])).rows[0].id;
    const entries=(await db.query("select * from public.audit_logs where action='worship.update'")).rows;
    assert.equal(entries.length,3);
    assert.doesNotMatch(JSON.stringify(entries),/confidential handoff/);
    const sunday=(await db.query("select to_char(d+(7-extract(isodow from d)::int),'YYYY-MM-DD') v from (select (now() at time zone 'America/Los_Angeles')::date d) t")).rows[0].v;
    const readWeek=()=>week(null,null,sunday);
    const digest="a".repeat(64);
    const files={tab:"t.123",folder:"folder",digest,count:4,adsZip:"c".repeat(64)};
    const sync=async(revision,materials=files,day=sunday)=>(await db.query(
      "select public.worship_week($1,p_revision=>$2,p_materials=>$3) v",[day,revision,JSON.stringify(materials)])).rows[0].v;
    const save=async(key,revision,basis)=>(await db.query(
      "select public.worship_week($1,$2,$3,'done','','',$4,null,$5) v",
      [sunday,key,revision,key==="script"?"private script":null,basis])).rows[0].v;
    await login(2);
    await assert.rejects(sync(0),/forbidden/);
    await login(3);
    assert.equal((await readWeek()).canImport,false);
    await assert.rejects(sync(0,files,shiftWeek(sunday,-1)),/invalid/);
    await assert.rejects(sync(0,{...files,rows:["private"]}),/invalid/);
    await assert.rejects(sync(0,{...files,folder:"../../bad"}),/invalid/);
    const synced=await sync(0);
    await assert.rejects(sync(0),/changed/);
    await assert.rejects(save("script",0,digest),/check_ads/);
    assert.ok(adsConfirmed(await save("ads",0,digest)));
    await save("bulletin",0,synced.basis.bulletin);
    await save("adSlides",0,synced.basis.adSlides);
    const completed=await save("script",0,digest);
    assert.equal(needsReview(completed,"script"),false);
    const offline=await sync(1,{sheetError:true,docsError:true,driveError:true});
    assert.equal(offline.materials.digest,digest);
    assert.equal(offline.materials.folder,"folder");
    assert.equal(adsConfirmed(offline),false);
    assert.ok(needsReview(offline,"ads"));
    const updated=await sync(2,{...files,digest:"b".repeat(64)});
    for(const key of ["ads","script","bulletin","adSlides"]) assert.ok(needsReview(updated,key),key);
    assert.equal(updated.tasks.script.script,"private script");
    await assert.rejects(save("ads",1,digest),/changed/);
    await login(1);
    assert.equal((await readWeek()).canImport,true);
    await db.exec("reset role");
    await db.query("insert into public.sermon_materials(state,data) values('ready',$1)",[JSON.stringify({date:sunday,manuscript:"secret"})]);
    await login(3);
    const metadata=await readWeek();
    assert.equal(metadata.sermon,"ready");
    assert.equal(metadata.canSermon,false);
    assert.doesNotMatch(JSON.stringify(metadata),/secret/);
    await db.exec("reset role");
    assert.doesNotMatch(JSON.stringify((await db.query("select * from public.audit_logs where action like 'worship.%'")).rows),/private script|confidential handoff/);
    await login(5);
    await permit(4,"revoke",ticket);
    await login(4);
    await assert.rejects(week("music",2),/forbidden/);
  } finally { await db.close(); }
});
