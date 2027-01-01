import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const {cueFocusKey, validCueAssignee, worshipCues, worshipCueFocus, worshipCueGaps, worshipCuePeople} = appModuleLoader()("src/lib/worship-cue.ts");
const base = {day:"2026-12-13", current:"2026-12-13", canAds:true};
const start = {phase:"start", title:"Welcome", body:"Hello"};
const end = {phase:"end", title:"After", body:"Closing"};

test("a newly entered response does not have to be in the opening set", () => {
  const { emptyResponseSong } = appModuleLoader()("src/lib/worship-music.ts");
  const song = emptyResponseSong();
  song.title += "New title";
  const cues = worshipCues({ ...base, songs: ["Opening", song.title] });
  assert.equal(cues[4].lines.join(","), "Opening");
  assert.equal(cues[8].lines.join(","), "New title");
});

test("December template retains second-level timings, and an earlier service shifts the entire sheet",()=>{
  const rows=worshipCues(base);
  assert.equal(rows.map(c=>c.start).join(" "),
    "13:50:00 14:00:00 14:00:30 14:01:00 14:04:00 14:26:00 14:29:00 14:34:00 15:09:00 15:17:00 15:18:00 15:20:00 15:20:00");
  const earlier=worshipCues({...base,time:"10:30"});
  assert.equal(earlier[0].lines.join(","),"10:25,10:29");
  assert.equal(earlier.at(-1).start,"11:50:00");
  assert.equal(rows[3].waiting,"cueWaitAds");
  assert.equal(rows[4].waiting,"cueWaitSongs");
  assert.equal(rows[5].personPending,"cueWaitPrayer");
  assert.equal(rows[7].waiting,"cueWaitSermon");
  assert.equal(rows.at(-1).title,"cueCommunity");
  assert.equal(worshipCues({...base,day:"2027-01-03"}).at(-1).waiting,"cueWaitAds");
});

test("date-specific overrides, distinct response and sending songs, and explicit non-first closing",()=>{
  const data={...base,prayer:"roster",host:"assigned",songs:["A","B","설교 후 찬양: A"],
    order:[{title:"대표 기도",person:"Override"},{title:"다음 주 기도",person:"Not this week"},
      {title:"찬양",body:"old"},{title:"결단 찬양",body:"old"},{title:"파송 찬양",body:"Send"}],
    ads:[start,end,{...start,title:"Second"}],sermon:{title:"Light",preacher:"Speaker",passage:"John"}};
  const cues=worshipCues(data);
  assert.equal(cues[2].owner,"assigned");
  assert.equal(cues[3].notices.map(a=>a.title).join(","),"Welcome,Second");
  assert.equal(cues[4].lines.join(","),"A,B");
  assert.equal(cues[5].owner,"Override");
  assert.equal(cues[7].owner,"Speaker");
  assert.equal(cues[8].lines.join(),"A");
  assert.equal(cues[10].lines.join(),"Send");
  assert.equal(cues.at(-1).notices[0].title,"After");
  const unconfirmed=worshipCues({...data,songs:[]});
  assert.equal(unconfirmed[4].waiting,"cueWaitSongs");
  assert.equal(unconfirmed[8].waiting,"cueWaitResponse");
  assert.equal(worshipCues({...base,prayer:"roster"})[5].owner,"roster");
});

test("cue gaps include only missing and authorized running-order information", () => {
  const complete = { ...base, host:"Host", prayer:"Prayer", ads:[start], songs:["Song"],
    sermon:{ title:"Light", passage:"John", preacher:"Speaker" }, slides:{ sermonSlides:true, adSlides:true }, script:true };
  const gaps = source => [...worshipCueGaps(source, worshipCues(source))];
  assert.deepEqual(gaps(complete), []);
  assert.deepEqual(gaps({ ...complete, prayer:undefined, slides:{ ...complete.slides, adSlides:false }, script:false }),
    ["cueMissingPrayer","cueMissingAdSlides","cueMissingScript"]);
  assert.deepEqual(gaps({ ...base, team:"music", publishedOnly:true, canAds:false, songs:[] }), ["cueMissingSongs"]);
  assert.deepEqual(gaps({ ...base, team:"service", publishedOnly:true, canAds:true, songs:["Song"], script:false,
    slides:{ sermonSlides:false, adSlides:false } }), ["cueMissingAds"]);
});

test("focus highlights only the chosen person's assignments and the relevant handoffs", () => {
  const cues = worshipCues({ ...base, host: "Avery", prayer: "Jordan",
    order: [{ title:"예배 후 광고", person:"Jordan" }, { title:"성경봉독", person:"  Jordan  " }],
    ads: [start, end] });
  assert.deepEqual([...worshipCuePeople(cues)], ["Avery", "Jordan"]);
  const jordan = worshipCueFocus(cues, "person:Jordan");
  assert.deepEqual([...jordan.primary], ["cuePrayer", "cueReading", "cueClosing"]);
  assert.ok(jordan.preparation.has("cuePraise"));
  assert.ok(!jordan.primary.has("cueAnnouncements"));
  assert.deepEqual([...jordan.guides], ["cueGuideHost", "cueGuidePrayer", "cueGuideReader"]);
  assert.equal(worshipCueFocus(cues, "person:Unknown"), null);
});

test("team focus can highlight an unassigned slot and filters only already-visible warnings", () => {
  const musicWeek = { ...base, team:"music", publishedOnly:true, canAds:false, songs:[] };
  const cues = worshipCues(musicWeek);
  const music = worshipCueFocus(cues, "role:music");
  assert.deepEqual([...music.primary], ["cuePraise", "cueResponse", "cueSending"]);
  assert.ok(music.preparation.has("cuePrepare"));
  const operations = worshipCueFocus(cues, "role:service");
  assert.deepEqual([...worshipCueGaps(musicWeek, cues).filter(gap => operations.gaps.has(gap))], ["cueMissingSongs"]);
  assert.equal(worshipCueFocus(cues, "role:unknown"), null);
});

test("cue does not count a legacy slide review against a missing or replaced file", async () => {
  const calls = [];
  const {readCue} = appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{},supabase:{rpc:async(name,args)=>{
      calls.push([name,args]);
      if (name === "read_worship_cue") return {data:{...base, team:"service", slides:{sermonSlides:true,adSlides:true}}};
      return {data:{ ...base, advertisementsConfirmed:true, materials:{sermonZip:"found"}, checked:"2026-12-12",
        basis:{sermonSlides:"new"}, tasks:{sermonSlides:{state:"done",basis:"old"}, adSlides:{state:"done"}} }};
    }}})},
  }})("src/app/worship/cue/actions.ts");
  const cue = await readCue(base.day);
  assert.deepEqual({ ...cue.slides }, {sermonSlides:false,adSlides:false});
  assert.equal(cue.materials, undefined);
  assert.deepEqual(structuredClone(calls), [["read_worship_cue",{p_day:base.day}],["worship_team_week",{p_day:base.day,p_team:"service"}]]);
});

test("cue action reads only authorized dates, and rejects changed legacy sheets",async()=>{
  let calls=0, reads=0;
  const data={...base, legacyDigest:"approved"};
  const {readCue}=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{},supabase:{rpc:async(name,args)=>{
      calls++;assert.equal(name,"read_worship_cue");assert.equal(args.p_day,base.day);return {data};
    }}})},
    "@/lib/worship-sources":{announcements:async()=>{reads++;return {digest:"changed",rows:[start]};}},
  }})("src/app/worship/cue/actions.ts");
  assert.equal(await readCue("2026-12-12"),"denied");
  assert.equal(calls,0);
  const rejected=await readCue(base.day);
  assert.equal(rejected.sheetFailed,true);
  assert.equal(rejected.ads,undefined);
  assert.equal(rejected.legacyDigest,undefined);
  data.ads=[start];
  assert.equal((await readCue(base.day)).ads[0].title,"Welcome");
  assert.equal(reads,1);
});

test("cue sheet projects one open Sunday, enforcing team, source, version and publication boundaries", {timeout:90000}, async () => {
  const db = new PGlite();
  const read = file => readFileSync(new URL("../"+file, import.meta.url), "utf8");
  const get = async (expr,params=[]) => (await db.query("select "+expr+" as value",params)).rows[0].value;
  const [admin, music, ops, pending, host, leader] = Array.from({length:6},()=>crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth;" +
      "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;");
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema=read("db/schema.sql"), migration=read("db/128_worship_cue.sql");
    assert.ok(schema.includes(migration));
    await db.exec(schema.slice(0,schema.indexOf(migration)));
    await db.transaction(tx=>tx.exec(migration));
    for(const [i,id] of [admin,music,ops,pending,host,leader].entries()){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"Person "+i,["admin","member","member","member","member","leader"][i],i===3?"new":"active"]);
    }
    for(const role of ["anon","service_role","authenticated"])
      assert.equal(await get("has_function_privilege($1,'public.read_worship_cue(date)','execute')",[role]),role==="authenticated");
    const [prior,day,next]=await get("array(select (app_private.duty_sunday()+i*7)::text from generate_series(-1,1)i)");
    const cue=(d=day)=>get("read_worship_cue($1)",[d]);
    await db.query("insert into app_private.worship_team_assignments values($1,'music'),($2,'service'),($3,'music')",[music,ops,pending]);
    await db.query("insert into app_private.worship_duties(sunday,step,member_id,account) values($1,'script',$2,$2)",[day,host]);
    await db.query("insert into public.sermon_materials(state,data) values('ready',$1)",[{date:day,title:"Light",preacher:"Pastor",passage:"John",manuscript:"secret"}]);
    await db.query("insert into public.bulletin_prayer_roster(start_date,names,version) values($1,array['secret','Prayer'],1)",[prior]);
    await db.query("insert into public.bulletin(event_date,title,draft_content,version,published) values($1,'Sunday',$2,1,false)",
      [day,{time:"14:30",sections:[{visible:true,rows:[{title:"기도",person:"Override"},{title:"다음 주 기도",person:"secret"}]}]}]);
    await db.query("insert into app_private.worship_music_plans values($1,1,true,$2,'secret')",[day,JSON.stringify([{title:"Song",flow:"secret"}])]);
    await db.query("insert into app_private.announcement_weeks(sunday,revision,source,rows,digest) values($1,1,'app',$2,'ok')",
      [day,JSON.stringify([{phase:"start",title:"Notice",body:"Detail",url:""}])]);
    await db.query("insert into app_private.worship_materials(sunday,revision,snapshot) values($1,1,'{}')",[day]);
    await db.query("insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis) values($1,'ads','done','','secret','ok')",[day]);
    for (const id of [host,pending]) {
      await login(id);
      await assert.rejects(cue(),/forbidden/);
    }
    await login(admin);
    await assert.rejects(cue(next),/week_locked/);
    await assert.rejects(cue("2026-12-28"),/invalid_day/);
    assert.equal((await cue(prior)).sermon,undefined);
    const full=await cue();
    assert.equal(full.host,"Person 4");
    assert.equal(full.prayer,"Prayer");
    assert.equal(full.order[0].person,"Override");
    assert.equal(full.sermon.title,"Light");
    assert.deepEqual(full.songs,["Song"]);
    assert.equal(full.ads[0].title,"Notice");
    assert.doesNotMatch(JSON.stringify(full),/secret/);
    for (const id of [ops,music,leader]) {
      await login(id);
      const scoped=await cue();
      assert.doesNotMatch(JSON.stringify(scoped),/secret|Override|Prayer|Light|Person 4/);
      assert.equal(scoped.publishedOnly,true);
      assert.equal(!!scoped.ads,id!==music);
      assert.equal(!!scoped.songs,id!==leader);
    }
    await db.exec("reset role; update app_private.worship_music_plans set ready=false; update app_private.worship_tasks set basis='stale'; update public.bulletin set content=draft_content,published=true");
    await login(ops);
    assert.equal((await cue()).order[0].person,"Override");
    assert.deepEqual((await cue()).songs,[]);
    assert.equal((await cue()).ads,undefined);
    await db.exec("reset role; delete from app_private.worship_team_assignments");
    await login(ops);
    await assert.rejects(cue(),/forbidden/);
  } finally { await db.close(); }
});

test("individual custom assignments focus by row identity even for duplicate titles and guest names", () => {
  const layout = [
    { id:"custom-a", title:"Story", assignee:"person:Alex Lee" },
    { id:"custom-b", title:"Story", assignee:"person:Jordan" },
    "cuePrayer", { id:"custom-c", title:"Story", assignee:"role:service" },
    { id:"custom-d", title:"Story" }, { id:"custom-e", title:"Closing", assignee:"person:Alex  Lee" },
  ];
  const cues = worshipCues({ ...base, prayer:"Jordan", cueSettings:{edits:{layout}} });
  assert.deepEqual([...worshipCuePeople(cues)],["Alex Lee","Jordan"]);
  const selected = value => {
    const focus = worshipCueFocus(cues, value);
    return [...cues.filter(cue => focus.primary.has(cueFocusKey(cue))).map(cue => cue.id)];
  };
  assert.deepEqual(selected("person:Alex Lee"),["custom-a","custom-e"]);
  assert.equal(worshipCueFocus(cues,"person:Alex Lee").guides.length,0);
  assert.deepEqual(selected("person:Jordan"),["custom-b","cuePrayer"]);
  assert.deepEqual(selected("role:prayer"),["cuePrayer"]);
  assert.deepEqual(selected("role:service"),["custom-c"]);
  assert.equal(cues[3].team,"wwOps");
  assert.equal(cues[4].owner,undefined);
  assert.equal(worshipCueFocus(cues.slice(1,-1),"person:Alex Lee"),null);
  for (const value of ["role:service","person:Alex Lee","person:"+"a".repeat(60)]) assert.ok(validCueAssignee(value));
  for (const value of ["person:  ","person:x\ny","person:"+"a".repeat(61),"role:constructor","role:admin","manual"]) assert.ok(!validCueAssignee(value));
});

test("only a unique directory match for the linked member enables personal cues", async () => {
  const source = { ...base, host:"정유진", prayer:"이하람 장로님",
    cueSettings:{ edits:{ layout:["cueWelcome","cuePrayer","cueAnnouncements",
      {id:"custom-a",title:"간증",assignee:"person:정유진 집사"}, {id:"custom-b",title:"간증",assignee:"person:유진"}] } } };
  const rows = [{id:"me",name:"정유진"},{id:"other",name:"이하람"}];
  let calls = 0, result = {data:rows, count:2};
  const supabase = { rpc(name, args, options) {
    calls++;
    assert.equal(name, "get_member_profile_directory");
    assert.equal(options.count, "exact");
    return {select(columns) {
      assert.equal(columns,"id,name");
      return {in(column, list) {
        assert.equal(column,"name");
        assert.ok(list.includes("이하람") && list.includes("정유진"));
        return result;
      }};
    }};
  }};
  const {myCueNames} = appModuleLoader({mocks:{
    "@/lib/supabase/request-auth": {getRequestAuth:async()=>({supabase,user:{id:"auth"}})},
  }})("src/app/worship/cue/my-assignments.ts");
  assert.deepEqual([...await myCueNames(source)],[]);
  assert.deepEqual([...await myCueNames(base,"me")],[]);
  assert.equal(calls,0);
  const mine = await myCueNames(source,"me");
  assert.deepEqual([...mine],["정유진","정유진 집사"]);
  const cues = worshipCues(source);
  const focus = worshipCueFocus(cues,"mine",mine);
  assert.deepEqual([...focus.primary],["cueWelcome","cueAnnouncements","custom-a"]);
  assert.deepEqual([...focus.guides],["cueGuideHost"]);
  assert.ok(focus.preparation.has("cueVideo"));
  assert.deepEqual([...await myCueNames(source,"other")],["이하람 장로님"]);
  assert.equal(worshipCueFocus(cues,"",mine),null);
  assert.equal(worshipCueFocus(cues,"mine",[]),null);
  assert.deepEqual([...worshipCueFocus(cues,"role:prayer",mine).primary],["cuePrayer"]);
  assert.equal(worshipCueFocus(cues.filter(cue=>cue.title==="cuePrayer"),"mine",mine),null);
  result = {data:[...rows,{id:"second",name:"정유진"}],count:3};
  assert.deepEqual([...await myCueNames(source,"me")],[]);
  result = {data:rows,count:3};
  assert.deepEqual([...await myCueNames(source,"me")],[]);
  result = {data:rows,count:2,error:{message:"unavailable"}};
  assert.deepEqual([...await myCueNames(source,"me")],[]);
});

test("view overrides follow duty slots through reorder, preserve automatic cues and stay separate by role", () => {
  const id = "custom-75d13618-a241-4628-9e7f-5470e87d368c";
  const custom = { id, title:"Guest" };
  const data = { ...base, host:"Host", prayer:"Prayer", ads:[{ ...start, piano:true }], cueSettings:{
    edits:{ layout:["cueWelcome","cueAnnouncements","cuePrayer",custom,"cuePraise"] },
  }};
  const views = {
    "role:music":{marks:{ cuePrayer:"primary", cuePraise:"none", [id]:"preparation" }},
    "lead:cueWelcome":{marks:{ cueWelcome:"preparation", cuePrayer:"primary", cueAnnouncements:"none" }, guide:"Stand by"},
  };
  const cues = worshipCues(data);
  const music = worshipCueFocus(cues, "role:music", [], views);
  assert.ok(music.primary.has("cueAnnouncements"));
  assert.ok(music.primary.has("cuePrayer"));
  assert.ok(!music.primary.has("cuePraise"));
  assert.ok(music.preparation.has(id));
  assert.ok(worshipCueFocus(cues,"role:host",[],views).primary.has("cueWelcome"));
  for (const selected of ["mine","person:Host"]) {
    const personal = worshipCueFocus(cues.slice().reverse(),selected,["Host"],views);
    assert.deepEqual([...personal.primary],["cuePrayer"]);
    assert.ok(personal.preparation.has("cueWelcome"));
    assert.equal(personal.guideText,"Stand by");
  }
  assert.equal(worshipCueFocus(cues,"person:Prayer",[],views).guideText,undefined);
  assert.equal(worshipCueFocus(cues,"mine",["Other"],views), null);
  assert.deepEqual([...worshipCueFocus(cues,"mine",["Host"],{}).primary],["cueWelcome","cueAnnouncements"]);
});
