import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const { worshipMusicLink, isNativeWorshipMusic, copyResponseSong, responseTitleLimit, worshipSongTitle } = loadTsModule("../src/lib/worship-music.ts");
const { worshipSongTextFile } = loadTsModule("../src/lib/worship-song-export.ts");
const { needsReview } = loadTsModule("../src/lib/worship-materials.ts");
const { splitWorshipFlow, joinWorshipFlow, splitWorshipFlowLabel, withWorshipFlowNumber, worshipFlowLimit, worshipPartLyricsTextLimit } =
  loadTsModule("../src/lib/worship-song-flow.ts");
const song = {title:"Synthetic song A",key:"G",flow:"Intro → Verse → Chorus",scoreUrl:"https://example.com/score",referenceUrl:""};

test("a segue never follows a moved boundary or a response copy", () => {
  const { retainSegues } = loadTsModule("../src/lib/worship-music.ts");
  const first = { id: "first", song: { ...song, segue: true } };
  const next = { id: "next", song };
  const extra = { id: "extra", song };
  const before = [first, next];
  assert.equal(retainSegues(before,[extra,first,next])[1].song.segue,true);
  assert.equal(retainSegues(before,[first,extra,next])[0].song.segue,undefined);
  assert.equal(retainSegues(before,[next,first])[1].song.segue,undefined);
  assert.equal(retainSegues(before,[first])[0].song.segue,undefined);
  assert.equal(copyResponseSong(first.song).segue,undefined);
  assert.equal(first.song.segue,true);
});

test("a response song is a separate editable copy with the existing post-sermon marker", () => {
  const source = { ...song, referenceUrl: "https://example.com/demo", partLyrics: [{ label: "Verse", text: "Original" }] };
  const copy = copyResponseSong(source);
  assert.equal(copy.title, "설교 후 찬양: " + song.title);
  assert.equal(worshipSongTitle(copy.title), song.title);
  assert.deepEqual(JSON.parse(JSON.stringify(copy)), { ...source, title: copy.title });
  copy.key = "A";
  copy.partLyrics[0].text = "Edited";
  assert.equal(source.key, "G");
  assert.equal(source.partLyrics[0].text, "Original");
  assert.equal(copyResponseSong(copy), null);
  assert.equal(copyResponseSong({ ...song, title: "  설교후찬양：Test" }), null);
  assert.equal(copyResponseSong({ ...song, title: " " }), null);
  assert.equal(copyResponseSong({ ...song, title: "a".repeat(responseTitleLimit) }).title.length, 120);
  assert.equal(copyResponseSong({ ...song, title: "a".repeat(responseTitleLimit + 1) }), null);
});

test("song text keeps repeated numbered labels, line breaks and song order without exporting unused lyrics", () => {
  const contents = worshipSongTextFile({
    title: "예배 / 테스트",
    flow: "Intro → Verse 1 → Chorus 2 → Verse 1",
    partLyrics: [
      { label: "Verse 1", text: "첫 줄\r\n둘째 줄\r\n\r\n한 줄 예시" },
      { label: "Chorus 2", text: "후렴 예시" },
      { label: "Bridge", text: "Unused fixture" },
    ],
  }, 2);
  assert.equal(contents.filename, "03 - 예배 테스트.txt");
  assert.equal(contents.text, "[Verse 1]\n첫 줄\n둘째 줄\n\n한 줄 예시\n\n[Chorus 2]\n후렴 예시\n\n[Verse 1]\n첫 줄\n둘째 줄\n\n한 줄 예시\n");
  assert.equal(worshipSongTextFile(song, 0), null);
});

test("song form keeps repeated sections, numbered verses and custom arrangement notes", () => {
  const parts = Array.from(splitWorshipFlow("Intro -> Verse 1\nChorus → Bridge (2×) → Chorus"));
  assert.deepEqual(parts, ["Intro", "Verse 1", "Chorus", "Bridge (2×)", "Chorus"]);
  assert.equal(joinWorshipFlow(parts), "Intro → Verse 1 → Chorus → Bridge (2×) → Chorus");
  assert.deepEqual(Array.from(splitWorshipFlow("조용히 시작, 인도 후 함께")), ["조용히 시작, 인도 후 함께"]);
  assert.equal(joinWorshipFlow([]), "");
});

test("song form fits the existing flow limit without truncating existing sections", () => {
  const longSection = "A".repeat(worshipFlowLimit - 2);
  assert.equal(joinWorshipFlow([longSection, "B"]), longSection + "→B");
  assert.equal(joinWorshipFlow([longSection, "B", "C"]), null);
});

test("song form adjusts group numbers without changing ProPresenter label spelling", () => {
  assert.deepEqual({ ...splitWorshipFlowLabel("Verse 12") }, { group: "Verse", separator: " ", number: "12" });
  const labels = [
    withWorshipFlowNumber("Verse", "1"),
    withWorshipFlowNumber("Chorus", "01"),
    withWorshipFlowNumber("Pre-Chorus 2", "10"),
    withWorshipFlowNumber("Bridge 3", ""),
  ];
  assert.equal(joinWorshipFlow(labels), "Verse 1 → Chorus 01 → Pre-Chorus 10 → Bridge");
  assert.equal(withWorshipFlowNumber("VERSE  08", "9"), "VERSE  9");
  assert.equal(withWorshipFlowNumber("Ending", "1x"), null);
});

test("native completion does not become stale when the previous Google tab changes", () => {
  assert.equal(needsReview({tasks:{music:{state:"done",basis:"native-music:2"}},basis:{music:"previous-tab"}}, "music"),false);
  assert.equal(needsReview({tasks:{music:{state:"done",basis:"old-tab"}},basis:{music:"previous-tab"}}, "music"),true);
  assert.equal(isNativeWorshipMusic({basis:"native-music:2"}),true);
  assert.equal(isNativeWorshipMusic({basis:"native-music:0"}),false);
  assert.equal(worshipMusicLink(song.scoreUrl),song.scoreUrl);
  for (const link of ["javascript:alert(0)", "http://example.com", "https://login@example.com/x", "https://example.com\\path"]) {
    assert.equal(worshipMusicLink(link),"");
  }
});

test("setlist permission, revisions, date locks and task state use the same transaction", {timeout: 90000}, async () => {
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth;" +
      "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;");
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema = read("db/schema.sql");
    const lyricsMigration = read("db/114_worship_part_lyrics.sql");
    assert.ok(schema.includes(read("db/112_worship_music_plans.sql").trimEnd()));
    const lyricsStart = schema.indexOf(lyricsMigration);
    assert.ok(lyricsStart >= 0);
    await db.exec(schema.slice(0, lyricsStart));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    const [admin, music, other, pending] = Array.from({length:4}, () => crypto.randomUUID());
    for (const [i,id] of [admin,music,other,pending].entries()) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"Synthetic "+i,i?"member":"admin",i===3?"new":"active"]);
    }
    const get=async(sql,args=[]) => (await db.query(sql,args)).rows[0].value;
    const day=await get("with d as (select (now() at time zone 'America/Los_Angeles')::date as local_day) select (local_day+7-extract(isodow from local_day)::int)::text as value from d");
    const next=await get("select ($1::date+7)::text as value",[day]);
    const prior=await get("select ($1::date-7)::text as value",[day]);
    const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
    const plan = date => get("select read_worship_music_plan($1) as value",[date]);
    const save = (date, version, ready, songs = [song], memo = "Private rehearsal note") => get(
      "select save_worship_music_plan($1,$2,$3,$4,$5) as value",[date,version,ready,JSON.stringify(songs),memo]);
    await db.exec("set role anon");
    await assert.rejects(plan(day),/permission denied/);
    for (const id of [music, other, pending]) {
      await login(id);
      await assert.rejects(plan(day),/forbidden/);
      await assert.rejects(save(day,0,true),/forbidden/);
    }
    await login(admin);
    await db.query("select set_worship_team_assignments($1,array['music'],'{}'::text[])",[music]);
    await db.query("select set_worship_team_assignments($1,array['service'],'{}'::text[])",[other]);
    await login(other);
    await assert.rejects(save(day,0,true),/forbidden/);
    await login(music);
    await assert.rejects(db.exec("select * from app_private.worship_music_plans"),/permission denied/);
    await assert.rejects(save(day,0,true,[]),/invalid_input/);
    await assert.rejects(save(day,0,true,[{...song,scoreUrl:"https://fake@example.com"}]),/invalid_input/);
    const draft=await save(day,0,false);
    assert.equal(draft.version,1);
    assert.equal(draft.task.state,"working");
    assert.equal(draft.task.basis,"native-music:1");
    await db.exec("reset role");
    await db.exec(lyricsMigration);
    const presenceMigration = read("db/162_worship_music_editors.sql");
    const presenceBody = schema.split("-- 162_worship_music_editors.sql\n")[1];
    assert.equal(presenceBody.split(/^-- \d{3}_\w+\.sql$/m)[0].trim(),presenceMigration.split("end $newavely_once$;")[1].trim());
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations (name text,version text,statements text[])");
    await db.exec(presenceMigration);
    const segueMigration = read("db/163_worship_song_segue.sql");
    const segueBody = schema.split("-- 163_worship_song_segue.sql\n")[1];
    assert.equal(segueBody.split(/^-- \d{3}_\w+\.sql$/m)[0].trim(),segueMigration.split("end $newavely_once$;")[1].trim());
    await db.exec(segueMigration);
    const first = crypto.randomUUID(), secondTab = crypto.randomUUID(), manager = crypto.randomUUID();
    const editors = (session,active=true,date=day) => get("select public.worship_music_editors($1,$2,$3) as value",[date,session,active]);
    await db.exec("set role anon");
    await assert.rejects(editors(first), /permission denied/);
    for (const id of [pending,other]) {
      await login(id);
      await assert.rejects(editors(first),/forbidden/);
    }
    await login(music);
    await assert.rejects(db.exec("select * from app_private.worship_music_editors"),/permission denied/);
    await assert.rejects(editors(first,true,prior),/week_read_only/);
    await assert.rejects(editors(first,true,next),/week_read_only/);
    assert.deepEqual(await editors(first),[]);
    assert.deepEqual(await editors(secondTab),[]);
    await editors(first,false);
    await login(admin);
    assert.deepEqual(await editors(manager),["Synthetic 1"]);
    await login(music);
    assert.deepEqual(await editors(secondTab),["Synthetic 0"]);
    await editors(secondTab,false);
    await login(admin);
    assert.deepEqual(await editors(manager),[]);
    await db.exec("reset role; update app_private.worship_music_editors set expires_at=now()-interval '1 second'");
    await login(music);
    assert.deepEqual(await editors(first),[]);
    assert.deepEqual(await plan(day),draft);
    assert.equal(draft.songs[0].partLyrics,undefined);
    const fixtureText="Synthetic line A\nSynthetic line B\n\nStandalone synthetic line";
    const verse={label:"Verse 1",text:fixtureText};
    const chorus={label:"Chorus 1",text:"Different synthetic slide text"};
    const second={...song,title:"Synthetic song B",flow:"Intro → Verse 1 → Chorus 1 → Chorus 1",scoreUrl:"",partLyrics:[verse,chorus]};
    for (const invalid of [
      null, [verse,verse], [{...verse,extra:true}], [{...verse,label:"Verse 1 → Chorus 1"}],
      [{...verse,text:"X".repeat(worshipPartLyricsTextLimit+1)}],
    ]) {
      await assert.rejects(save(day,1,false,[{...second,partLyrics:invalid}]),/invalid_input/);
    }
    await assert.rejects(save(day,1,true,[{...song,segue:true}]),/invalid_input/);
    for (const segue of ["true",null,false,1]) {
      await assert.rejects(save(day,1,true,[{...song,segue},second]),/invalid_input/);
    }
    const setlist=[{...second,segue:true},song,copyResponseSong(second)];
    const ready=await save(day,1,true,setlist);
    assert.equal(ready.task.state,"done");
    assert.equal(ready.version,2);
    assert.equal((await plan(day)).songs[0].segue,true);
    assert.deepEqual((await plan(day)).songs.map(row=>row.title),["Synthetic song B","Synthetic song A","설교 후 찬양: Synthetic song B"]);
    assert.deepEqual((await plan(day)).songs[0].partLyrics,[verse,chorus]);
    assert.deepEqual((await plan(day)).songs[2].partLyrics,[verse,chorus]);
    assert.equal((await save(day,2,true,setlist)).version,2);
    const teamWeek=await get("select worship_team_week($1,'music') as value",[day]);
    assert.equal(teamWeek.tasks.music.state,"done");
    assert.doesNotMatch(JSON.stringify(teamWeek),/Synthetic line A|partLyrics/);
    await assert.rejects(save(day,1,false),/changed/);
    await assert.rejects(save(prior,0,true),/week_read_only/);
    await assert.rejects(plan(next),/week_locked/);

    await login(other);
    await assert.rejects(plan(day),/forbidden/);
    await login(admin);
    await assert.rejects(db.query("select worship_week($1,p_step=>'music',p_revision=>2,p_state=>'working')",[day]),/music_plan_required/);
    await db.query("select set_worship_week_open($1,true)",[next]);
    assert.deepEqual(await editors(manager,true,next),[]);
    await login(music);
    assert.deepEqual(await editors(first),[]);
    assert.equal((await save(next,0,false)).editable,true);
    await login(admin);
    await db.query("select set_worship_team_assignments($1,'{}'::text[],array['music'])",[music]);
    assert.deepEqual(await editors(manager),[]);
    await login(music);
    await assert.rejects(editors(first),/forbidden/);
    await assert.rejects(save(day,2,false),/forbidden/);

    await db.exec("reset role");
    const audit=await db.query("select metadata from audit_logs where action='worship.music.save'");
    assert.equal(audit.rows.length,3);
    assert.doesNotMatch(JSON.stringify(audit.rows),/Private rehearsal note|Synthetic song|Synthetic line A|partLyrics/);

    const handoffMigration = read("db/117_worship_song_handoff.sql");
    assert.ok(schema.includes(handoffMigration.trimEnd()));
    await db.exec(handoffMigration);
    const list = date => get("select public.read_worship_song_exports($1) as value",[date]);
    const file = (index, version) => get("select public.read_worship_song_exports($1,$2,$3) as value",[day,index,version]);
    await db.exec("set role anon");
    await assert.rejects(list(day),/permission denied/);
    await login(pending);
    await assert.rejects(file(0,2),/forbidden/);
    await login(admin);
    await db.query("select set_worship_team_assignments($1,array['music'],'{}'::text[])",[music]);
    await login(music);
    await assert.rejects(list(day),/forbidden/);
    await login(other);
    assert.deepEqual(await list(day), {
      version:2, ready:true,
      songs:[{title:"Synthetic song B",downloadable:true},{title:"Synthetic song A",downloadable:false},
        {title:"설교 후 찬양: Synthetic song B",downloadable:true}],
    });
    assert.deepEqual(await file(0,2), {title:second.title,flow:second.flow,partLyrics:[verse,chorus]});
    assert.deepEqual(await file(2,2), {title:setlist[2].title,flow:second.flow,partLyrics:[verse,chorus]});
    assert.equal(await file(3,2),null);
    await assert.rejects(file(0,1),/changed/);
    await assert.rejects(save(day,2,true),/forbidden/);
    await login(admin);
    await db.query("select set_worship_week_open($1,false)",[next]);
    await login(other);
    await assert.rejects(list(next),/week_locked/);
    await login(admin);
    await db.query("select set_worship_team_assignments($1,'{}'::text[],array['service'])",[other]);
    await login(other);
    await assert.rejects(file(0,2),/forbidden/);
  } finally {
    await db.close();
  }
});
