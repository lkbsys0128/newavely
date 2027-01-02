import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";
import { sourceFixture } from "./helpers/worship-sources.mjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const { isSunday, shiftWeek, steps, groups } = loadTsModule("../src/lib/weekly-worship.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
const { reviewScript, applyScriptChanges } = loadTsModule("../src/lib/worship-script-review.ts");
const { matchesSunday, archiveMatches, scriptRows, needsReview, adsConfirmed } = loadTsModule("../src/lib/worship-materials.ts");
const { createScript, hostFields, scriptIssue, reorder, splitScript, combine, numberItems, welcome, greeting } = loadTsModule("../src/lib/worship-mc.ts");
const draftScript=(day,rows)=>createScript(rows,hostFields(day));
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

test("worship workspaces share the seven tasks, only link to valid views and preserve the selected week", () => {
  const { worshipTeamIds, commonWorshipTasks, tasksForWorshipView, parseWorshipTeam,
    parseWorshipTask, worshipTaskView, worshipHref, worshipSermonHref, worshipTeamHomeHref, worshipTeamForPath } = loadTsModule("../src/lib/worship-workspaces.ts");
  const mapped = [...commonWorshipTasks, ...worshipTeamIds.flatMap(team => tasksForWorshipView(team))];
  assert.deepEqual(mapped.sort(), [...steps].sort());
  assert.equal(parseWorshipTeam("toString"), undefined);
  assert.equal(parseWorshipTeam(["music"]), undefined);
  assert.equal(worshipTeamForPath("/worship/teams/service"), "service");
  assert.equal(worshipTeamForPath("/worship/teams/unknown"), undefined);
  assert.equal(worshipTeamForPath("/worship/preview"), undefined);
  assert.equal(parseWorshipTask("ads", "service"), "ads");
  assert.equal(parseWorshipTask("ads", "admin"), undefined);
  assert.equal(parseWorshipTask("script"), "script");
  assert.equal(worshipHref(worshipTaskView("ads"), "2026-12-20"),
    "/worship/teams/service?date=2026-12-20&task=ads");
  assert.equal(worshipHref({ team: "service" }, "2026-12-20"),
    "/worship/teams/service?date=2026-12-20");
  assert.equal(worshipHref({}, "2026-12-20"), "/worship?date=2026-12-20");
  assert.equal(worshipTeamHomeHref("service", "2026-12-20"), "/worship/teams/service?date=2026-12-20");
  assert.equal(worshipTeamHomeHref("welcome", "2026-12-20"), "/ministry/welcome?date=2026-12-20");
  assert.equal(worshipTeamHomeHref("groups", "2026-12-21"), "/ministry/groups");
  assert.equal(worshipSermonHref("2026-12-20"), "/sermons?date=2026-12-20");
  assert.equal(worshipHref({ task: "script" }, "2026-12-21"), "/worship?task=script");
  assert.equal(worshipHref({ team: "music" }, "2026-12-20", { pending: "1" }),
    "/worship/preview?pending=1&date=2026-12-20&team=music");
});

test("worship links keep the selected Sunday without URLSearchParams.size (Chrome 91)", t => {
  t.mock.getter(URLSearchParams.prototype, "size", () => undefined);
  const { worshipHref, cueHref, prayerHref } = loadTsModule("../src/lib/worship-workspaces.ts");
  const sunday = "2026-12-20";
  assert.equal(worshipHref({ team: "service" }, sunday), "/worship/teams/service?date=2026-12-20");
  assert.equal(worshipHref({ team: "service", task: "ads" }, sunday),
    "/worship/teams/service?date=2026-12-20&task=ads");
  assert.equal(cueHref(sunday), "/worship/cue?date=2026-12-20");
  assert.equal(prayerHref(sunday), "/worship?date=2026-12-20&prayer=1#prayer-leader");
  assert.equal(worshipHref(), "/worship");
  assert.equal(cueHref("2026-12-21"), "/worship/cue");
});

test("untouched tasks stay neutral while waiting and active tasks are distinct", () => {
  const { worshipTaskProgress, worshipTaskStatus } = loadTsModule("../src/lib/worship-progress.ts");
  const day = "2027-01-03";
  const week = { day, tasks: {} };
  for (const step of ["sermon", "music", "ads", "sermonSlides", "adSlides", "bulletin", "script"]) {
    assert.equal(worshipTaskStatus(week, step, day).state, "todo", step);
  }
  const waiting = { day, tasks: { script: { state: "todo" }, adSlides: { state: "working" } },
    materials: { sermonZip: "file", managedAds: true } };
  assert.equal(worshipTaskStatus(waiting, "ads", day).state, "review");
  assert.equal(worshipTaskStatus(waiting, "script", day).state, "review");
  assert.equal(worshipTaskStatus(waiting, "adSlides", day).state, "working");
  assert.equal(worshipTaskStatus(waiting, "sermonSlides", day).state, "review");
  assert.equal(worshipTaskStatus(waiting, "sermonSlides", day).label, "wwSlideReviewPending");
  assert.equal(worshipTaskProgress(waiting, "sermonSlides"), "todo");
});

test("a submitted sermon completes only its preparation step, even without private details or a task", () => {
  const { worshipTaskProgress, worshipTaskStatus, nextWorshipTask } = loadTsModule("../src/lib/worship-progress.ts");
  const day = "2027-01-03";
  const week = { day, advertisementsConfirmed: true, tasks: {}, basis: { sermon: "new", sermonSlides: "new" } };
  for (const sermon of [undefined, "draft"]) {
    assert.equal(worshipTaskProgress({ ...week, sermon }, "sermon"), "todo");
  }
  assert.equal(worshipTaskProgress({ ...week, tasks: { sermon: { state: "working" } } }, "sermon"), "working");
  for (const state of [undefined, "todo", "working", "review", "done"]) {
    const ready = { ...week, sermon: "ready", tasks: {
      ...(state && { sermon: { state, basis: "old" } }),
      sermonSlides: { state: "done", basis: "old" },
    }, materials: { sermonZip: "file" } };
    assert.deepEqual({ ...worshipTaskStatus(ready, "sermon", day) }, { state: "done", label: "wwDone" });
    assert.equal(needsReview(ready, "sermon"), false);
    assert.equal(worshipTaskProgress(ready, "sermonSlides"), "review");
    assert.equal(nextWorshipTask(ready, day), "sermonSlides");
    assert.deepEqual([...steps].filter(key => worshipTaskProgress(ready, key) === "done").sort(), ["ads", "sermon"]);
  }
});

test("worship progress uses actual confirmation, publication and separate file and review states", () => {
  const { nextWorshipTask, worshipTaskProgress, worshipTaskStatus, worshipWaitsForAds } = loadTsModule("../src/lib/worship-progress.ts");
  const current = "2026-12-27";
  const tasks = Object.fromEntries(steps.map(key => [key, { state: "done" }]));
  tasks.music.basis = "native-music:1";
  const base = { day: current, advertisementsConfirmed: true, bulletin: "published", checked: "2026-12-26",
    materials: { digest: "current", sermonZip: "sermon", adsZip: "ads" }, tasks };
  assert.equal(nextWorshipTask(base, current), undefined);
  assert.equal(worshipTaskStatus(base, "bulletin", current).label, "wwPublished");
  assert.equal(worshipTaskStatus(base, "ads", current).label, "wwApproved");
  assert.equal(worshipTaskStatus(base, "music", current).label, "wwSetlistConfirmed");
  assert.deepEqual({ ...worshipTaskStatus(base, "sermonSlides", current) }, {
    state: "done", label: "wwSlideReviewed", file: "wwSlideFileUploaded",
  });

  const pending = { ...base, advertisementsConfirmed: false, tasks: {
    ...tasks, adSlides: { state: "todo" }, music: { state: "working", basis: "native-music:2" },
  } };
  assert.equal(nextWorshipTask(pending, current), "ads");
  assert.equal(worshipWaitsForAds(pending, "adSlides", current), true);
  assert.equal(worshipWaitsForAds(pending, "music", current), false);
  assert.equal(nextWorshipTask({ ...pending, day: "2026-12-20" }, current), undefined);
  assert.equal(nextWorshipTask({ ...pending, day: "2027-01-03" }, current), "music");
  assert.equal(worshipTaskStatus(pending, "ads", current).label, "adsPending");
  assert.equal(worshipTaskStatus(pending, "music", current).label, "wwSetlistDraft");
  assert.equal(worshipTaskStatus(pending, "bulletin", current).label, "wwPublished");

  const legacy = { ...base, bulletin: "draft", tasks: { ...tasks, music: { state: "done", basis: "legacy" } } };
  assert.equal(worshipTaskStatus(legacy, "bulletin", current).label, "wwBulletinDraftPending");
  assert.equal(worshipTaskStatus(legacy, "music", current).label, "wwSetlistMissing");

  const stale = { ...base, materials: { ...base.materials, adsZip: undefined },
    basis: { sermonSlides: "replacement" } };
  assert.deepEqual({ ...worshipTaskStatus(stale, "sermonSlides", current) }, {
    state: "review", label: "wwReview", file: "wwSlideFileUploaded",
  });
  assert.deepEqual({ ...worshipTaskStatus(stale, "adSlides", current) }, {
    state: "review", label: "wwReview", file: "wwSlideFileMissing",
  });
  assert.equal(worshipTaskProgress({ ...base, materials: { ...base.materials, driveError: true } }, "sermonSlides"), "review");
  assert.equal(nextWorshipTask(stale, current), "sermonSlides");
});

test("worship: match the exact Sunday and distinguish slide archives",()=>{
  for (const title of ["12/20","12/20 10:00 예배","주일 12월 20일","2026-12-20 예배","261220","20261220","12202026",
    "12/20/2026","12-20-26 예배","12 20 2026"]) {
    assert.ok(matchesSunday(title,"2026-12-20"),title);
  }
  for (const title of ["12/200","12/21","2025-12-20","20251220","Archived","12/20/2025","12.20.25 예배","12 20 2025"]) {
    assert.equal(matchesSunday(title,"2026-12-20"),false,title);
  }
  assert.ok(archiveMatches("말씀 슬라이드.zip".normalize("NFD"),"sermon"));
  assert.ok(archiveMatches("광고.ZIP","ads"));
  assert.ok(archiveMatches("12.13 광 고.ZIP ","ads"));
  assert.ok(archiveMatches("12.13 설 교.7z","sermon"));
  assert.equal(archiveMatches("설교.zip.bak","sermon"),false);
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

test("MC: separate Korean reading sections, explicit rosters, preserved facts and no post-prayer speech",()=>{
  const rows=[
    {phase:"start",title:"수련회",body:"12월 24일 오후 6시, $20\n장소: 본당\n신청: 안내 데스크"},
    {phase:"start",title:"안내",body:"오늘 주차는 북쪽입니다."},
    {phase:"end",title:"생일 축하",body:"작년명단"},
    {phase:"end",title:"모임",body:"각 순별로 모입니다."},
  ];
  const host={...hostFields("2027-01-03"),title:"빛",passage:"마 5:14",birthdays:"예시님, 가명",
    guests:"방문",range:"창세기",readers:"예제",prayer:true,greeting:"세상의 빛으로 살아요"};
  const text=createScript(rows,host);
  assert.equal(scriptIssue(host,text,rows),undefined);
  assert.match(text,/^할렐루야!/);
  assert.match(text,/앞으로 나와 주세요\.\n예시, 가명 형제자매님들입니다\.\n\[생일자들이 앞으로 나온 후\][\s\S]*\[축복 찬양\]/);
  assert.match(text,/이번 달 성경 통독 범위는 창세기입니다\.\n지난달 통독/);
  assert.doesNotMatch(text,/작년명단|수료하신/);
  assert.doesNotMatch(splitScript(text).end[1],/박수/);
  assert.match(splitScript(text).end[2],/환영의 박수/);
  assert.ok(splitScript(text).start.at(-1).endsWith("다 같이 일어나셔서 하나님께 영광의 박수를 올려드리며 찬양으로 예배를 시작하겠습니다."));
  assert.equal(text.match(/1\. 생일 축하/g).length,1);
  assert.equal(scriptIssue(host,text+"\n추가 안내",rows),"mcPrayer");
  for (const bad of ["$20","오후","본당","안내 데스크","예시, 가명","[축복 찬양]","할렐루야!","1. 수련회"]) {
    assert.ok(scriptIssue(host,text.replace(bad,"다른 내용"),rows),bad);
  }
  const {start,end}=splitScript(text);
  const moved=combine(reorder(start,2,1),end);
  assert.equal(scriptIssue(host,moved,rows),undefined);
  assert.equal(createScript(rows,host,"end",moved),moved);
  assert.equal(createScript(rows,host,"start",moved),text);
  assert.ok(scriptIssue(host,text.replace("생일을 진심으로","박수로 생일을 진심으로"),rows));
  assert.ok(scriptIssue(host,text.replace("진심으로","TBD"),rows));
  assert.ok(scriptIssue(host,createScript(rows.slice(1),host),rows));
});

test("MC: skip the duplicate opening welcome and keep the other announcements",()=>{
  const host={...hostFields("2027-01-03"),title:"빛",passage:"마 5:14",greeting:"세상의 빛으로 살아요"};
  const duplicate={phase:"start",title:"예배 환영",body:"함께 예배하시는 여러분을 환영합니다."};
  const rows=[
    duplicate,
    {phase:"start",title:"새가족 등록",body:"웰컴 데스크에 와 주세요."},
    {phase:"start",title:"예배 환영 행사",body:"안내 데스크에서 신청하세요."},
    {phase:"end",title:"순모임 안내",body:"각 순별로 모여 주세요."},
  ];
  const text=createScript(rows,host);
  const {start,end}=splitScript(text);
  assert.equal(start[0],welcome);
  assert.equal(start[1],greeting(host)+"\n[성도 간 인사]\n네, 감사합니다. 예배에 앞서 몇 가지 광고를 전달하겠습니다.");
  assert.match(text,/1\. 새가족 등록\n먼저, 웰컴 데스크에 와 주세요\./);
  assert.match(text,/2\. 예배 환영 행사\n마지막으로, 안내 데스크에서 신청하세요\./);
  assert.match(text,/1\. 순모임 안내/);
  assert.doesNotMatch(text,/함께 예배하시는 여러분을 환영합니다/);
  assert.equal(scriptIssue(host,text,rows),undefined);

  const existing=combine(numberItems([...start.slice(0,2),"1. 예배 환영\n먼저, "+duplicate.body,...start.slice(2)]),end)
    .replace("웰컴 데스크에 와 주세요.","웰컴 데스크에서 만나요.");
  assert.equal(scriptIssue(host,existing,rows),"mcOrder");
  const removal=reviewScript(existing,text).find(change=>change.before[0].startsWith("1. 예배 환영\n"));
  assert.ok(removal);
  assert.equal(removal.after.length,0);
  const updated=applyScriptChanges(existing,[removal]);
  assert.equal(updated,text.replace("웰컴 데스크에 와 주세요.","웰컴 데스크에서 만나요."));
  assert.equal(scriptIssue(host,updated,rows),undefined);

  const welcomeOnly=[{...duplicate,title:" 예배  환영 ".normalize("NFD")}];
  const openingOnly=createScript(welcomeOnly,host);
  const {start:opening}=splitScript(openingOnly);
  assert.deepEqual([...opening],[welcome,greeting(host),start.at(-1)]);
  assert.equal(scriptIssue(host,openingOnly,welcomeOnly),undefined);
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

test("MC: a late insertion does not require accepting a rewrite of the next notice",()=>{
  const host={...hostFields("2027-01-03"),title:"빛",passage:"마 5:14"};
  const rows=[
    {phase:"start",title:"환영",body:"환영합니다."},
    {phase:"start",title:"모임",body:"본당에서 모입니다."},
    {phase:"end",title:"모임",body:"각 순별로 모입니다."},
  ];
  const parking={phase:"start",title:"주차",body:"북쪽입니다."};
  const before=createScript(rows,host).replace("본당에서 모입니다.","본당에서 함께 만나요.");
  const nextRows=[rows[0],parking,...rows.slice(1)];
  const proposed=createScript(nextRows,host);
  const changes=reviewScript(before,proposed);
  assert.equal(changes.length,2);
  assert.match(changes[0].after[0],/^2\. 주차/);
  const selected=applyScriptChanges(before,[changes[0]]);
  assert.match(selected,/3\. 모임\n마지막으로, 본당에서 함께 만나요\./);
  assert.equal(scriptIssue(host,selected,nextRows),undefined);
  assert.deepEqual(splitScript(selected).end,splitScript(before).end);
  assert.equal(applyScriptChanges(before,changes),proposed);
  assert.equal(applyScriptChanges(before,[changes[1]]),createScript(rows,host));
  const removed=reviewScript(selected,createScript(rows,host));
  assert.equal(applyScriptChanges(selected,[removed[0]]),before);
});

test("MC: inserting between notices changes only automatic numbering and transition cues",()=>{
  const host={...hostFields("2027-01-03"),title:"평안",passage:"요 14:27"};
  const rows=["첫 소식","회의","보충","마침"].map(title=>({phase:"start",title,body:title+"입니다."}));
  const before=createScript(rows,host);
  for(let i=0;i<=rows.length;i++) {
    const after=createScript(rows.toSpliced(i,0,{phase:"start",title:"추가",body:"추가합니다."}),host);
    const changes=reviewScript(before,after);
    assert.equal(changes.length,1);
    assert.equal(applyScriptChanges(before,changes),after);
    assert.equal(applyScriptChanges(after,reviewScript(after,before)),before);
  }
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
    const migration=read("db/084_weekly_worship.sql").trimEnd()+"\n\n"+read("db/085_worship_week_access.sql").trimEnd();
    const migrationStart=schema.indexOf(migration);
    assert.ok(migrationStart>0);
    await db.exec(schema.slice(0,migrationStart));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    for(const [n,role] of [[1,"admin"],[2,"leader"],[3,"member"],[4,"member"],[5,"owner"],[6,"member"]]){
      await db.exec(`insert into auth.users(id) values('${id(n)}');
        insert into public.members(id,auth_user_id,name,role,status)
        values('${id(n+100)}','${id(n)}','Person ${n}','${role}','active')`);
    }
    const login=n=>db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}'`);
    await login(1);
    await db.query("select public.manage_individual_permission('grant',$1,'sermons','member')",[id(106)]);
    await login(6);
    await db.query("select public.manage_individual_permission('request',$1,'calendar','member',p_reason=>'Fixture')",[id(106)]);
    await db.exec("reset role");
    const existingPermissions=()=>db.query("select id,capability,status from public.individual_permissions order by capability");
    const before=(await existingPermissions()).rows;
    assert.deepEqual(before.map(({capability,status})=>[capability,status]),[["calendar","pending"],["sermons","granted"]]);
    await db.transaction(async(tx)=>{ await tx.exec(migration); });
    assert.deepEqual((await existingPermissions()).rows,before);
    const assignmentMigration = read("db/109_worship_team_assignments.sql");
    assert.ok(schema.indexOf(assignmentMigration, migrationStart + migration.length) > 0);
    const announcementMigration = read("db/111_worship_announcement_team.sql");
    assert.ok(schema.indexOf(announcementMigration) > schema.indexOf(assignmentMigration));
    await db.transaction(async tx => { await tx.exec(assignmentMigration); });
    await db.transaction(async tx => { await tx.exec(announcementMigration); });
    // Match the exposed members table grants omitted from this schema fixture slice.
    await db.exec("grant select, update on public.members to authenticated");

    const sunday=(await db.query("select to_char(d+(7-extract(isodow from d)::int),'YYYY-MM-DD') v from (select (now() at time zone 'America/Los_Angeles')::date d) t")).rows[0].v;
    const past=shiftWeek(sunday,-1),next=shiftWeek(sunday,1),later=shiftWeek(sunday,2);
    const opening=(open,day=next)=>db.query("select public.set_worship_week_open($1,$2)",[day,open]);
    let target=sunday;
    const week=async (step=null,rev=null,day=target)=>(await db.query(
      "select public.worship_week($1,$2,$3,'done','Tester','confidential handoff') v",[day,step,rev])).rows[0].v;
    const permit=(n,op="grant",ticket=null)=>db.query(
      "select public.manage_individual_permission($1,$2,'ministryLead','member',$3)",[op,id(100+n),ticket]);
    await db.exec("set role anon");
    await assert.rejects(week(),/permission denied/);
    await assert.rejects(opening(true),/permission denied/);
    await login(3);
    await assert.rejects(week(),/forbidden/);
    await assert.rejects(permit(4),/access_denied/);
    await login(2);
    assert.equal((await week()).editor,false);
    await assert.rejects(opening(true),/forbidden/);
    await assert.rejects(week("music",0),/forbidden/);
    await login(6);
    const existingReader=await week();
    assert.equal(existingReader.canSermon,true);
    assert.equal(existingReader.editor,false);
    await login(1);
    assert.equal((await week()).editor,true);
    await permit(3);
    await permit(4);
    assert.equal((await week()).canManageOpening,true);
    assert.equal((await week()).nextOpen,false);
    await assert.rejects(week(null,null,next),/week_locked/);
    for (const date of [past,sunday,later]) await assert.rejects(opening(true,date),/invalid_day/);
    assert.equal((await week(null,null,past)).editor,false);
    await assert.rejects(week("music",0,past),/week_read_only/);
    await opening(true);
    await opening(true);
    assert.equal((await week()).nextOpen,true);
    target=next;
    await login(3);
    assert.equal((await week()).canManageOpening,false);
    await assert.rejects(opening(false),/forbidden/);
    await assert.rejects(db.query("select * from app_private.worship_early_openings"),/permission denied/);
    await assert.rejects(week(null,null,later),/week_locked/);
    await assert.rejects(week("ads",0),/check_ads/);
    await assert.rejects(db.query("select * from app_private.worship_tasks"),/permission denied/);
    assert.equal((await week("music",0)).tasks.music.revision,1);
    await login(4);
    assert.equal((await week("sermon",0)).tasks.music.assignee,"Tester");
    await assert.rejects(week("music",0),/changed/);
    assert.equal((await week("music",1)).tasks.music.who,"Person 4");
    await assert.rejects(week("music",1),/changed/);
    await assert.rejects(week("music",0,"2026-12-21"),/invalid_day/);
    assert.deepEqual((await week(null,null,sunday)).tasks,{});
    await login(5);
    await assert.rejects(week("sermon",0,past),/week_read_only/);
    await opening(false);
    await login(4);
    await assert.rejects(week(),/week_locked/);
    await assert.rejects(week("music",2),/week_locked/);
    await login(1);
    await opening(true);
    assert.equal((await week()).tasks.music.revision,2);
    await db.exec("reset role");
    assert.equal((await db.query("select * from public.audit_logs where action='worship.opening'")).rows.length,3);
    const ticket=(await db.query("select id from public.individual_permissions where member_id=$1",[id(104)])).rows[0].id;
    const entries=(await db.query("select * from public.audit_logs where action='worship.update'")).rows;
    assert.equal(entries.length,3);
    assert.doesNotMatch(JSON.stringify(entries),/confidential handoff/);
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
    await assert.rejects(sync(0,files,past),/week_read_only/);
    await assert.rejects(sync(0,files,next),/invalid/);
    const early=await sync(0,{tab:"t.123"},next);
    assert.equal(early.materials.sheetPending,true);
    assert.equal(early.canImport,false);
    await assert.rejects(sync(0,{...files,rows:["private"]}),/invalid/);
    await assert.rejects(sync(0,{...files,folder:"../../bad"}),/invalid/);
    await assert.rejects(sync(0,{...files,sheetId:"bad"}),/invalid/);
    await assert.rejects(sync(0,{sheetError:true,sheetIssue:"raw provider response"}),/invalid/);
    await assert.rejects(save("ads",0,null),/check_ads/);
    const synced=await sync(0);
    await assert.rejects(sync(0),/changed/);
    await assert.rejects(save("script",0,synced.basis.script),/check_ads/);
    assert.ok(adsConfirmed(await save("ads",0,digest)));
    await save("bulletin",0,synced.basis.bulletin);
    await save("adSlides",0,synced.basis.adSlides);
    const basis=synced.basis.script;
    const claim=()=>db.query("select public.claim_worship_edit($1,$2)",[sunday,basis]);
    await assert.rejects(claim(),/forbidden/);
    const host={...hostFields(sunday),source:basis,title:"빛",passage:"마 5:14"};
    const script=createScript([{phase:"start",title:"예배",body:"이번 주 예배에 함께해 주세요."}],host);
    const saveDraft=async(revision,body,state="review",proof=null)=>(await db.query(
      "select public.worship_week($1,'script',$2,$3,'','',$4,null,$5,$6,$7) v",
      [sunday,revision,state,body,basis,JSON.stringify(host),proof])).rows[0].v;
    await saveDraft(0,"private script");
    await login(2);
    assert.doesNotMatch(JSON.stringify(await readWeek()),/private script|birthdays/);
    await assert.rejects(db.query("select public.worship_week($1,p_history=>true)",[sunday]),/forbidden/);
    await assert.rejects(db.query("select * from app_private.worship_script_versions"),/permission denied/);
    await login(1);
    for(let i=0;i<12;i++) await claim();
    await assert.rejects(claim(),/rate_limit/);
    await saveDraft(1,script);
    await assert.rejects(saveDraft(2,script,"done"),/review_required/);
    const review=async()=>(await db.query("select public.review_worship_script($1,2,$2) token",[sunday,id(1)])).rows[0].token;
    await assert.rejects(review(),/permission denied/);
    await db.exec("reset role; set role service_role");
    await assert.rejects(db.query("select public.review_worship_script($1,2,$2)",[past,id(1)]),/week_locked/);
    const token=await review();
    await login(1);
    await assert.rejects(saveDraft(2,script+"unsaved","done",token),/review_required/);
    const completed=await saveDraft(2,script,"done",token);
    assert.equal(completed.tasks.script.published,script);
    await assert.rejects(saveDraft(3,script,"done",token),/review_required/);
    const history=async()=>(await db.query("select public.worship_week($1,p_history=>true) v",[sunday])).rows[0].v.versions;
    assert.equal((await history()).length,3);
    await login(2);
    assert.equal((await readWeek()).tasks.script.published,script);
    assert.equal((await readWeek()).tasks.script.script,undefined);
    await login(1);
    assert.equal(needsReview(completed,"script"),false);
    const offline=await sync(1,{sheetError:true,docsError:true,driveError:true});
    assert.equal(offline.materials.digest,digest);
    assert.equal(offline.materials.folder,"folder");
    assert.equal(adsConfirmed(offline),false);
    assert.ok(needsReview(offline,"ads"));
    const updated=await sync(2,{...files,digest:"b".repeat(64)});
    for(const key of ["ads","script","bulletin","adSlides"]) assert.ok(needsReview(updated,key),key);
    assert.equal(updated.tasks.script.published,undefined);
    assert.equal(updated.tasks.script.script,script);
    const previous=(await history()).at(-1);
    await saveDraft(3,previous.script);
    assert.equal((await readWeek()).tasks.script.script,"private script");
    await login(3);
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
    await login(5);
    const header=["순서","제목","세부 내용","종류","링크"];
    const sheetRows=[["예배 시작광고 "+sunday],header,["1","주일 모임","오후 3시 본당에서 만납니다."],
      ["예배 후 광고 "+shiftWeek(sunday,-1)],header,["1","순모임","순별로 모입니다."],["2","생일 축하","명단: 김예시"]];
    const aiInputs=[];
    const rpc=async(name,params)=>{
      const entries=Object.entries(params).filter(([,v])=>v!==undefined);
      const args=entries.map(([key],i)=>key+"=>$"+(i+1)).join(",");
      assert.ok(["worship_week","worship_team_week","review_worship_script","claim_worship_edit"].includes(name));
      const data=(await db.query("select public."+name+"("+args+") v",entries.map(([,v])=>typeof v==="object"?JSON.stringify(v):v))).rows[0].v;
      return {data};
    };
    const {load,paths}=sourceFixture({sunday,sheetRows,rewrite:input=>{
      aiInputs.push(input);
      return {text:"먼저, 오후 3시 본당에서 만나겠습니다.",warnings:[]};
    },mocks:{
      "@/lib/prayer-meetings":{seattleDate:()=>sunday},
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:id(5)},supabase:{rpc}})},
      "@/lib/supabase/service-role":{createServiceRoleClient:()=>({rpc:async(...args)=>{
        await db.exec("reset role; set role service_role");
        try{return await rpc(...args);}finally{await login(5);}
      }})},
    }});
    const actions=load("src/app/worship/actions.ts");
    await db.exec("reset role");
    await db.query("update app_private.worship_materials set checked_at=now()-interval '6 minutes' where sunday=$1",[sunday]);
    await login(2);
    const reader=await actions.refreshWorshipWeek();
    assert.equal(reader.week.editor,false);
    assert.equal(reader.week.sourceRevision,3);
    assert.equal(paths.length,0);
    await login(5);
    const failed=await actions.refreshWorshipWeek();
    assert.equal(failed.week.materials.sheetIssue,"wrong_week");
    assert.equal(failed.week.sourceRevision,4);
    assert.ok(paths.length>0);
    const checks=paths.length;
    const unchanged=await actions.refreshWorshipWeek();
    assert.equal(unchanged.week.sourceRevision,4);
    assert.equal(paths.length,checks);
    assert.equal(aiInputs.length,0);
    assert.equal(adsConfirmed(failed.week),false);
    assert.equal(failed.week.tasks.script.script,"private script");
    sheetRows[3][0]="예배 후 광고 "+sunday;
    const {week:fresh}=await actions.worshipAction({day:sunday,sync:4});
    assert.equal(fresh.materials.sheetIssue,undefined);
    assert.equal(fresh.materials.sheetId,7);
    assert.match(fresh.links.ads,/#gid=7$/);
    assert.equal(fresh.materials.count,3);
    const currentDigest=fresh.materials.digest;
    const earlyHost={...hostFields(sunday),source:fresh.basis.script};
    assert.equal(adsConfirmed(fresh),false);
    const provisional=await actions.hostDraft(sunday,currentDigest,earlyHost,"all","");
    assert.match(provisional.text,/오후 3시 본당/);
    assert.equal(aiInputs.length,0);
    const earlyUpdate={key:"script",state:"review",revision:4,script:provisional.text,host:earlyHost,
      basis:fresh.basis.script,digest:currentDigest,assignee:"",note:""};
    const provisionalSave=await actions.worshipAction({day:sunday,update:earlyUpdate});
    assert.equal(provisionalSave.week.tasks.script.revision,5);
    assert.equal(provisionalSave.week.tasks.script.script,provisional.text);
    assert.equal(adsConfirmed(provisionalSave.week),false);
    assert.equal((await actions.worshipAction({day:sunday,update:{...earlyUpdate,revision:5,state:"done",reviewed:true}})).error,"wwCheckAds");
    await login(2);
    const readOnly=await readWeek();
    assert.equal(readOnly.tasks.script.script,undefined);
    assert.equal(readOnly.tasks.script.published,undefined);
    await login(5);
    const approved=await actions.worshipAction({day:sunday,update:{key:"ads",state:"done",revision:1,
      digest:currentDigest,basis:currentDigest,assignee:"",note:""}});
    assert.ok(adsConfirmed(approved.week));
    const fields={...host,source:fresh.basis.script,closing:true,birthdays:"",prayer:true,instructions:"정중하게"};
    const generated=await actions.hostDraft(sunday,currentDigest,fields,"all","");
    assert.match(generated.text,/오후 3시/);
    assert.equal(generated.host.birthdays,"김예시");
    assert.match(generated.text,/김예시 형제자매님들입니다/);
    const body=splitScript(generated.text).start[2].split("\n")[1];
    const edited=await actions.hostDraft(sunday,currentDigest,fields,"all",generated.text,
      {kind:"start",title:"주일 모임",body});
    assert.match(edited.text,/만나겠습니다/);
    assert.equal(aiInputs.length,1);
    assert.doesNotMatch(JSON.stringify(aiInputs),/김예시|순모임|secret/);
    const update={key:"script",state:"review",revision:5,script:generated.text.replace(body,edited.text),
      host:generated.host,basis:fresh.basis.script,digest:currentDigest,assignee:"",note:""};
    const compare=(text,scope="all")=>actions.hostDraft(sunday,currentDigest,fields,scope,text);
    assert.equal((await compare(update.script)).canRetain,true);
    assert.equal((await compare(update.script,"start")).canRetain,false);
    assert.equal((await compare(update.script.replace("오후 3시","오후 5시"))).canRetain,false);
    const stored=await actions.worshipAction({day:sunday,update});
    assert.equal(stored.week.tasks.script.revision,6);
    const final={...update,state:"done",revision:6,reviewed:true};
    sheetRows[3][0]="예배 후 광고 "+shiftWeek(sunday,-1);
    assert.equal((await actions.worshipAction({day:sunday,update:final})).error,"wwWrongWeek");
    sheetRows[3][0]="예배 후 광고 "+sunday;
    sheetRows[2][2]="오후 6시 본당에서 만납니다.";
    assert.equal((await actions.worshipAction({day:sunday,update:final})).error,"wwSheetChanged");
    sheetRows[2][2]="오후 3시 본당에서 만납니다.";
    const altered={...final,host:{...generated.host,birthdays:"다른이름"}};
    assert.equal((await actions.worshipAction({day:sunday,update:altered})).error,"mcNames");
    const publicResult=await actions.worshipAction({day:sunday,update:final});
    assert.equal(publicResult.week.tasks.script.published,update.script);
    assert.match(publicResult.week.tasks.script.published,/\[목사님 기도\]/);
    await login(2);
    assert.equal((await readWeek()).tasks.script.published,update.script);

    // A revision deliberately edited by the host may differ from the sheet.
    const manual={...update,revision:7,host:{...generated.host,manual:true},
      script:"할렐루야! 반갑습니다.\n\n1. 새 안내\n오후 5시 교육관에서 만나요.\n\n함께 찬양하겠습니다."};
    await assert.rejects(rpc("worship_week",{p_day:sunday,p_step:"script",p_revision:7,p_state:"review",
      p_host:manual.host,p_script:manual.script}),{code:"42501"});
    await login(5);
    const savedManual=await actions.worshipAction({day:sunday,update:manual});
    assert.equal(savedManual.week.tasks.script.revision,8);
    assert.equal(savedManual.week.tasks.script.published,update.script);
    const release={...manual,revision:8,state:"done",reviewed:true};
    const publishManual=patch=>actions.worshipAction({day:sunday,update:{...release,...patch}});
    assert.equal((await publishManual({script:manual.script+"!"})).error,"wwConflict");
    assert.equal((await publishManual({reviewed:false})).error,"mcReview");
    assert.equal((await publishManual({revision:7})).error,"wwConflict");
    sheetRows[2][2]="다른 일정";
    assert.equal((await publishManual({})).error,"wwSheetChanged");
    sheetRows[2][2]="오후 3시 본당에서 만납니다.";
    const released=await publishManual({});
    assert.equal(released.week?.tasks.script.published,manual.script,released.error);
    const {saveAndPublishScript}=load("src/app/worship/script-publication.ts");
    const submit=update=>actions.worshipAction({day:sunday,update});
    const edits={...release,revision:9,script:manual.script.replace("5시","6시")};
    let saved;
    const saveAndPublish=changes=>saveAndPublishScript({...edits,...changes},submit,week=>{saved=week.tasks.script;});
    assert.equal((await saveAndPublish({reviewed:false})).error,"mcReview");
    assert.equal(saved,undefined);
    sheetRows[2][2]="오후 6시 본당에서 만납니다.";
    assert.equal((await saveAndPublish({})).error,"wwSheetChanged");
    assert.equal(saved.state,"review");
    assert.equal(saved.script,edits.script);
    assert.equal(saved.published,manual.script);
    await login(2);
    assert.equal((await readWeek()).tasks.script.published,manual.script);
    await login(5);
    sheetRows[2][2]="오후 3시 본당에서 만납니다.";
    const revised={revision:saved.revision,script:manual.script.replace("5시","7시")};
    const result=await saveAndPublish(revised);
    assert.equal(result.week?.tasks.script.revision,revised.revision+2,result.error);
    assert.equal(result.week.tasks.script.published,revised.script);
    await login(2);
    assert.equal((await readWeek()).tasks.script.published,revised.script);
    assert.equal(await actions.scriptHistory(sunday).catch(()=>null),null);
    await db.exec("reset role");
    assert.doesNotMatch(JSON.stringify((await db.query("select * from public.audit_logs where action like 'worship.%'")).rows),/private script|confidential handoff|김예시|정중하게/);
    await login(5);
    await permit(4,"revoke",ticket);
    await login(4);
    await assert.rejects(week("music",2),/forbidden/);

    const setTeams = (member, teams, expected = []) => db.query(
      "select public.set_worship_team_assignments($1,$2::text[],$3::text[])", [id(member), teams, expected]);
    const memberTeams = async () => (await db.query("select public.worship_team_assignments() v")).rows[0].v;
    const teamWeek = async (team, day = sunday) => (await db.query(
      "select public.worship_team_week($1,$2) v", [day, team])).rows[0].v;
    await login(1);
    await db.query("update public.members set custom_fields=$1::jsonb where id=$2", [JSON.stringify({ ministries: ["찬양팀", "기존 봉사"] }), id(104)]);
    await login(4);
    assert.deepEqual(await memberTeams(), []);
    await assert.rejects(teamWeek("music"), /forbidden/);
    await assert.rejects(setTeams(104, ["music"]), /forbidden/);
    await assert.rejects(db.query("update public.members set custom_fields=$1::jsonb where id=$2", [JSON.stringify({ ministries: ["행정팀"] }), id(104)]), /forbidden/);
    await assert.rejects(db.query("select public.worship_team_assignments($1)", [id(105)]), /forbidden/);
    await login(2);
    await assert.rejects(setTeams(104, ["music"]), /forbidden/);
    await login(1);
    await assert.rejects(setTeams(105, ["music"]), /forbidden/);
    await assert.rejects(setTeams(104, ["unknown"]), /invalid/);
    await setTeams(104, ["music", "service"]);
    await assert.rejects(setTeams(104, ["welcome"]), /changed/);
    assert.deepEqual((await db.query("select custom_fields->'ministries' v from public.members where id=$1", [id(104)])).rows[0].v,
      ["찬양팀", "예배운영팀", "기존 봉사"]);
    await login(4);
    assert.deepEqual(await memberTeams(), ["music", "service"]);
    await assert.rejects(readWeek(), /forbidden/);
    await assert.rejects(teamWeek("admin"), /forbidden/);
    await assert.rejects(teamWeek(null), /forbidden/);
    const songs = await teamWeek("music", next);
    assert.equal(songs.editor, false);
    assert.equal(songs.canImport, false);
    assert.deepEqual(Object.keys(songs.tasks), ["music"]);
    assert.equal(songs.tasks.music.revision, 2);
    const production = await teamWeek("service");
    assert.ok(!Object.hasOwn(production.tasks, "script") && Object.hasOwn(production.tasks, "ads"));
    assert.equal(production.editor, false);
    assert.equal(production.canImport, false);
    assert.equal(production.advertisementsConfirmed, true);
    assert.equal(production.materials.sheetId, undefined);
    const scoped = await actions.readWorshipTeamWeek(sunday, "service");
    assert.ok(scoped.week.tasks.ads);
    assert.equal(scoped.week.links.ads, undefined);
    assert.equal(scoped.week.links.script, undefined);
    await login(5);
    await opening(false);
    await login(4);
    await assert.rejects(teamWeek("music", next), /week_locked/);
    await login(1);
    await setTeams(104, ["welcome", "admin"], ["music", "service"]);
    await login(4);
    await assert.rejects(teamWeek("music"), /forbidden/);
    await assert.rejects(teamWeek("service"), /forbidden/);
    const administration = await teamWeek("admin");
    assert.deepEqual(administration.tasks, {});
    assert.deepEqual(administration.basis, {});
    assert.equal(administration.materials, null);
    assert.equal(administration.advertisementsConfirmed, null);
    const welcome = await teamWeek("welcome");
    assert.deepEqual(welcome.tasks, {});
    assert.equal(welcome.materials, null);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from public.audit_logs where action='worship.teams.assign'")).rows[0].n, 2);
    await db.query("update public.members set status='inactive' where id=$1", [id(104)]);
    await login(4);
    await assert.rejects(teamWeek("welcome"), /forbidden/);
    await assert.rejects(memberTeams(), /forbidden/);
    await db.exec("reset role; set role anon");
    await assert.rejects(teamWeek("welcome"), /permission denied/);
    await assert.rejects(memberTeams(), /permission denied/);
  } finally { await db.close(); }
});
