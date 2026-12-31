import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { announcementRow, announcementRows, announcementImport, placeAnnouncement } = load("src/lib/announcements.ts");
const { worshipCues, worshipCueFocus, announcementCues } = load("src/lib/worship-cue.ts");
const row = { phase:"start", category:"", title:"Private title", body:"Private detail", url:"https://example.com/" };
const rows = [row, {...row, phase:"end", playback:true}, {...row, piano:true, playback:true}, {...row, phase:"other", piano:true}];

test("weekly cues follow the notice through reordering without entering templates or public bulletin rows", () => {
  assert.ok(announcementRows.safeParse(rows).success);
  assert.ok(!announcementRow.safeParse(rows[2]).success);
  for (const invalid of [{piano:"true"},{playback:1},{piano:null},{sound:true}])
    assert.ok(!announcementRows.safeParse([{...row,...invalid}]).success);
  assert.doesNotMatch(JSON.stringify(announcementImport(rows)),/piano|playback/);
  const moved = placeAnnouncement(rows,2,rows[2],0);
  assert.equal(moved[0].piano,true);
  assert.equal(moved[0].playback,true);
  assert.equal(moved[2].piano,undefined);
  assert.equal(moved[1],rows[1]);
});

test("team focus follows approved audio without changing personal assignments, times or excluded slots", () => {
  const source = {day:"2026-12-27", current:"2026-12-27", canAds:true, ads:rows, host:"Alex"};
  const cues = worshipCues(source);
  const focus = role => worshipCueFocus(cues, "role:" + role).primary;
  assert.equal(cues[3].audio[0].number,2);
  assert.equal(cues.at(-1).audio[0].number,1);
  assert.equal(announcementCues(source,"other")[0].number,1);
  assert.ok(focus("music").has("cueAnnouncements"));
  assert.ok(!focus("music").has("cueClosing"));
  assert.ok(focus("service").has("cueClosing"));
  assert.deepEqual([...worshipCueFocus(cues,"mine",["Alex"]).primary],["cueWelcome","cueAnnouncements","cueClosing"]);
  const restricted = {...source, canAds:false, ads:undefined, pianoSlots:[{phase:"end",number:3}]};
  const music = worshipCues(restricted);
  assert.equal(music.at(-1).title,"cueClosing");
  assert.equal(music.at(-1).audio[0].number,3);
  assert.equal(music.at(-1).audio[0].title,"");
  assert.equal(music.at(-1).audio[0].playback,false);
  assert.deepEqual(music.map(c=>c.start),cues.map(c=>c.start));
  assert.equal(worshipCues({...restricted,cueSettings:{edits:{layout:["cuePrayer"]}}}).length,1);
});

test("152 persists audio on the approved version only and redacts music-only assignments", {timeout:90000}, async () => {
  const db = new PGlite();
  const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
  const get = async (expr, args=[]) => (await db.query("select "+expr+" as value",args)).rows[0].value;
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  const [owner,music,ops,outsider] = Array.from({length:4},()=>crypto.randomUUID());
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const migration = read("db/152_announcement_audio.sql");
    const [base,body] = read("db/schema.sql").split("\n-- 152_announcement_audio.sql\n");
    assert.equal(body.split("\n-- 153_monthly_new_family_graduates.sql\n")[0].trim(),migration.split("end $newavely_once$;")[1].trim());
    await db.exec(base);
    await db.transaction(tx=>tx.exec(migration));
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'app_private.read_worship_cue_materials(date)','execute')",[role]),false);
      assert.equal(await get("has_function_privilege($1,'public.manage_weekly_announcements(date,text,integer,text,jsonb)','execute')",[role]),role==="authenticated");
    }
    for (const id of [owner,music,ops,outsider]) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,'Synthetic',$2,'active')",[id,id===owner?"owner":"member"]);
    }
    await db.query("insert into app_private.worship_team_assignments values($1,'music'),($2,'service')",[music,ops]);
    const day = await get("app_private.duty_sunday()::text");
    const cue = () => get("read_worship_cue($1)",[day]);
    const save = (version,items) => get("manage_weekly_announcements($1,'save',$2,'app',$3)",[day,version,JSON.stringify(items)]);
    const approve = version => get("manage_weekly_announcements($1,'approve',$2)",[day,version]);
    await login(owner);
    for (const invalid of [{piano:"true"},{playback:1},{piano:null},{playback:false},{sound:true}])
      await assert.rejects(save(0,[{...row,...invalid}]),/invalid/);
    assert.deepEqual((await save(0,rows)).rows,rows);
    await assert.rejects(save(0,[row]),/changed/);
    assert.equal((await cue()).ads,undefined);
    await login(music);
    assert.equal((await cue()).pianoSlots,undefined);
    await assert.rejects(save(1,[row]),/forbidden/);
    await login(owner);
    assert.ok((await approve(1)).approved);
    await login(ops);
    const full = await cue();
    assert.equal(full.ads[2].piano,true);
    assert.equal(full.ads[2].playback,true);
    assert.equal(full.ads[1].playback,true);
    assert.equal(full.ads[0].piano,undefined);
    await assert.rejects(save(2,[row]),/forbidden/);
    await login(music);
    await assert.rejects(get("read_weekly_announcements($1)",[day]),/forbidden/);
    const limited = await cue();
    assert.deepEqual(limited.pianoSlots,[{phase:"start",number:2},{phase:"other",number:1}]);
    assert.equal(limited.canAds,false);
    assert.doesNotMatch(JSON.stringify(limited),/Private|example.com|playback|"ads"/);
    await db.exec("reset role; update app_private.worship_tasks set basis='stale' where step='ads'");
    await login(music);
    assert.equal((await cue()).pianoSlots,undefined);
    await login(ops);
    assert.equal((await cue()).ads,undefined);
    await login(outsider);
    await assert.rejects(cue(),/forbidden/);
    await login(owner);
    await save(2,[row]);
    await login(music);
    assert.equal((await cue()).pianoSlots,undefined);
    await login(owner);
    await approve(3);
    assert.equal((await cue()).ads[0].piano,undefined);
    await login(music);
    assert.equal((await cue()).pianoSlots,undefined);
  } finally { await db.close(); }
});
