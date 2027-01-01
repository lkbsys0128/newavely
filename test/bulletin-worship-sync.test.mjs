import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const load = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const { reconcileBulletinWorship } = loadTsModule("../src/lib/bulletin-worship-sync.ts");
const { emptyBulletinContent, isScriptureRow, isWorshipPraiseRow, responseSongRow, validBulletinContent, newBulletinRow } = loadTsModule("../src/lib/bulletin-content.ts");

const adKey = "worship-ad-example";
const sermon = { title: "Hope", passage: "John 1:1", url: "https://www.biblegateway.com/passage/?search=John+1%3A1" };
const ad = body => ({ key: adKey, row: { ...newBulletinRow("Welcome"), body } });
const message = content => content.sections[0].rows.find(row => row.title === "말씀");
const scripture = content => content.sections[0].rows.find(isScriptureRow);
const praise = content => content.sections[0].rows.find(isWorshipPraiseRow);

test("manual response titles follow their row and survive opening praise sync", () => {
  const draft = emptyBulletinContent();
  const song = responseSongRow(draft);
  assert.equal(song.body, "");
  song.title = "결단찬양";
  song.body = "Manual response";
  draft.sections[0].rows.reverse();
  const { emptyResponseSong } = loadTsModule("../src/lib/worship-music.ts");
  const plan = reconcileBulletinWorship(draft, {}, { musicTitles: ["Opening", emptyResponseSong().title + "Other"] });
  assert.equal(validBulletinContent(plan.content), true);
  assert.equal(praise(plan.content).body, "Opening");
  assert.equal(responseSongRow(plan.content).body, "Manual response");
  assert.equal(responseSongRow(plan.content).id, song.id);

  draft.sections[0].rows.push(newBulletinRow("결단 찬양"));
  assert.equal(responseSongRow(draft), undefined);
  draft.sections[0].rows = [newBulletinRow("파송 찬양")];
  draft.sections[1].rows.push(newBulletinRow("결단 찬양"));
  assert.equal(responseSongRow(draft), undefined);
});

test("post-sermon reprises stay out of the opening praise row", () => {
  const musicTitles = ["First", "Second", "설교 후 찬양: First"];
  const plan = reconcileBulletinWorship(emptyBulletinContent(), {}, { musicTitles });
  assert.equal(praise(plan.content).body, "First\nSecond");
});

test("ordered song titles update the praise row while bulletin edits wait for explicit review", () => {
  const draft = emptyBulletinContent();
  praise(draft).title = "경배와찬양";
  praise(draft).person = "Guest worship leader";
  const first = reconcileBulletinWorship(draft, {}, { musicTitles: ["First", "Second", "First"] });
  assert.equal(first.updated, 1);
  assert.equal(praise(first.content).body, "First\nSecond\nFirst");
  assert.equal(praise(first.content).person, "Guest worship leader");
  const originalBody = "First\nSecond\nFirst";
  praise(first.content).body = "Manual list";
  const updated = { musicTitles: ["Second", "First"] };
  const review = reconcileBulletinWorship(first.content, first.entries, updated);
  assert.equal(praise(review.content).body, "Manual list");
  assert.equal(review.conflicts[0].kind, "music");
  assert.equal(review.conflicts[0].source.body, "Second\nFirst");
  const kept = reconcileBulletinWorship(review.content, review.entries, updated, new Map([["music", "keep"]]));
  assert.equal(praise(kept.content).body, "Manual list");
  assert.equal(reconcileBulletinWorship(kept.content, kept.entries, updated).conflicts.length, 0);
  const changed = reconcileBulletinWorship(review.content, review.entries, updated, new Map([["music", "replace"]]));
  assert.equal(praise(changed.content).body, "Second\nFirst");
  assert.equal(praise(reconcileBulletinWorship(changed.content, changed.entries, { musicTitles: [] }).content).body, "");
  assert.equal(first.entries.music.base.body, originalBody);

  draft.sections[0].rows = draft.sections[0].rows.filter(row => !isWorshipPraiseRow(row));
  const created = reconcileBulletinWorship(draft, {}, updated);
  const praiseIndex = created.content.sections[0].rows.findIndex(isWorshipPraiseRow);
  assert.equal(created.content.sections[0].rows[praiseIndex + 1].title, "기도");
});

test("confirmed worship sources fill untouched draft fields and preserve unrelated manual content", () => {
  const draft = emptyBulletinContent();
  message(draft).person = "Guest speaker";
  draft.sections[1].rows.push({ ...newBulletinRow("Other news"), body: "Edited in the bulletin" });
  draft.sections[2].rows.push(newBulletinRow("Notes"));
  const first = reconcileBulletinWorship(draft, {}, { sermon, announcements: [ad("First")] });
  assert.equal(first.updated, 3);
  assert.equal(first.conflicts.length, 0);
  assert.equal(message(first.content).body, "Hope");
  assert.equal(message(first.content).person, "Guest speaker");
  assert.equal(scripture(first.content).url, sermon.url);
  assert.deepEqual(first.content.sections[2], structuredClone(draft.sections[2]));
  assert.deepEqual(first.content.sections[1].rows[0], structuredClone(draft.sections[1].rows[0]));
  assert.equal(first.content.sections[1].rows[1].body, "First");
  assert.equal(message(draft).body, "");

  const next = reconcileBulletinWorship(first.content, first.entries, { sermon, announcements: [ad("First")] });
  assert.equal(next.updated, 0);
  assert.deepEqual(next.entries, first.entries);
  const removed = reconcileBulletinWorship(next.content, next.entries, { announcements: [] });
  assert.equal(removed.conflicts.length, 0);
  assert.equal(removed.content.sections[1].rows.length, 1);
});

test("manual edits survive current and changed source snapshots until explicitly replaced", () => {
  const first = reconcileBulletinWorship(null, {}, { sermon, announcements: [ad("First")] });
  message(first.content).body = "Manual title";
  const row = first.content.sections[1].rows[0];
  row.body = "Manual announcement";
  row.announcementPriority = "important";
  const unchanged = reconcileBulletinWorship(first.content, first.entries, { sermon, announcements: [ad("First")] });
  assert.equal(unchanged.conflicts.length, 0);

  const sources = { sermon: { ...sermon, title: "New title", passage: "John 1:1–4" }, announcements: [ad("New text")] };
  const review = reconcileBulletinWorship(first.content, first.entries, sources);
  assert.equal(message(review.content).body, "Manual title");
  assert.equal(scripture(review.content).body, "John 1:1–4");
  assert.deepEqual(Array.from(review.conflicts, ({ key }) => key), ["sermon", adKey]);
  const decided = reconcileBulletinWorship(review.content, review.entries, sources,
    new Map([["sermon", "keep"], [adKey, "replace"]]));
  assert.equal(decided.conflicts.length, 0);
  assert.equal(message(decided.content).body, "Manual title");
  assert.equal(decided.content.sections[1].rows[0].body, "New text");
  assert.equal(decided.content.sections[1].rows[0].announcementPriority, "important");
  assert.equal(reconcileBulletinWorship(decided.content, decided.entries, sources).conflicts.length, 0);
  assert.equal(reconcileBulletinWorship(decided.content, decided.entries, {
    ...sources, sermon: { ...sermon, title: "Later title" },
  }).conflicts[0].key, "sermon");
});

test("existing rows, manual deletion and missing sources stay safe on follow-up syncs", () => {
  const draft = emptyBulletinContent();
  message(draft).body = "Pre-feature title";
  const prior = { ...newBulletinRow("Welcome"), id: "sheet-0-row-1", body: "Pre-feature ad", url: "https://example.com/checked" };
  draft.sections[1].rows.push(prior);
  const preview = reconcileBulletinWorship(draft, {}, { sermon, announcements: [ad("Origin")] });
  assert.deepEqual(Array.from(preview.conflicts, ({ key }) => key), ["sermon", adKey]);
  const selected = reconcileBulletinWorship(preview.content, preview.entries, { sermon, announcements: [ad("Origin")] },
    new Map([[adKey, "replace"]]));
  assert.equal(selected.content.sections[1].rows.length, 1);
  assert.equal(selected.content.sections[1].rows[0].id, prior.id);
  assert.equal(selected.content.sections[1].rows[0].url, prior.url);
  const removed = reconcileBulletinWorship(selected.content, selected.entries, { announcements: [] });
  assert.equal(removed.conflicts[0].source, null);
  assert.equal(removed.content.sections[1].rows.length, 1);
  assert.equal(reconcileBulletinWorship(selected.content, selected.entries, {}).content.sections[1].rows.length, 1);

  selected.content.sections[1].rows = [];
  const deleted = reconcileBulletinWorship(selected.content, selected.entries, { announcements: [ad("Origin")] });
  assert.equal(deleted.content.sections[1].rows.length, 0);
  assert.equal(deleted.conflicts.length, 0);
  assert.equal(reconcileBulletinWorship(selected.content, selected.entries, {
    announcements: [ad("Edited source after manual deletion")],
  }).conflicts[0].current, null);
});

test("SQL authorizes only the sync service, rejects stale drafts and keeps public snapshots private", { timeout: 90000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(load("test/sql/storage-fixture.sql"));
    assert.ok(load("db/schema.sql").includes(load("db/110_bulletin_worship_sync.sql").trimEnd()));
    await db.exec(load("db/schema.sql"));
    await db.exec(load("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    const get = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
    const day = await get(`with d as(select (now() at time zone 'America/Los_Angeles')::date as day)
      select (day+(7-extract(isodow from day)::integer))::text as value from d`);
    const next = await get("select ($1::date+7)::text as value", [day]);
    const read = date => get("select public.read_bulletin_worship_sync($1) as value", [date]);
    const admin = "00000000-0000-4000-8000-000000000333";
    await db.query("insert into auth.users(id) values($1)", [admin]);
    await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,'관리자','admin','active')", [admin]);
    await db.query("insert into sermon_materials(version,state,data) values(1,'ready',$1)", [{ date: day, ...sermon, bibleUrl: sermon.url, manuscript: "secret source" }]);
    await db.query("insert into app_private.worship_materials(sunday,revision,snapshot) values($1,1,$2)", [day, { digest: "approved" }]);
    await db.query("insert into app_private.worship_tasks(sunday,step,state,basis,assignee,note) values($1,'ads','review','approved','','')", [day]);

    await db.exec("set role anon");
    await assert.rejects(read(day), /permission denied/);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(read(day), /permission denied/);
    await db.exec("reset role; set role service_role");
    const ready = await read(day);
    assert.equal(ready.source.adsDigest, null);
    assert.equal(ready.source.sermon.title, sermon.title);
    assert.equal(ready.source.musicTitles, null);
    assert.doesNotMatch(JSON.stringify(ready), /secret source/);
    assert.equal(await read(next), null);

    await db.exec("reset role; update app_private.worship_tasks set state='done'; set role service_role");
    const source = (await read(day)).source;
    assert.equal(source.adsDigest, "approved");
    const draft = reconcileBulletinWorship(null, {}, { sermon, announcements: [ad("Private draft")] });
    const commit = (version, revision, versionSource, plan) => get(
      "select public.commit_bulletin_worship_sync($1,$2,$3,$4,$5,$6,null) as value",
      [day, version, revision, versionSource, plan.content, plan.entries]);
    assert.deepEqual(await commit(0, 0, source, draft), { version: 1, revision: 1, changed: true });
    await db.exec("reset role; set role anon");
    assert.equal(await get("select public.get_public_bulletin() as value"), null);
    await db.exec("reset role; set role service_role");
    await assert.rejects(commit(0, 0, source, draft), /changed/);

    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${admin}'`);
    const published = await get("select public.save_web_bulletin('Sunday',$1,$2,1,true) as value", [day, draft.content]);
    assert.equal(published.version, 2);
    const originalPublic = await get("select public.get_public_bulletin() as value");
    await db.exec("reset role; update sermon_materials set version=2, data=jsonb_set(data,'{title}',to_jsonb('New source'::text)); set role service_role");
    const updated = await read(day);
    await assert.rejects(commit(2, 1, source, draft), /changed/);
    const changed = reconcileBulletinWorship(updated.draft.content, updated.history.entries, { sermon: updated.source.sermon });
    assert.deepEqual(await commit(2, 1, updated.source, changed), { version: 3, revision: 2, changed: true });
    assert.equal(message((await read(day)).draft.content).body, "New source");
    await db.exec("reset role");
    const songs = [{ title: "Fixture worship song", key: "G", flow: "Verse 1", scoreUrl: "", referenceUrl: "",
      partLyrics: [{ label: "Verse 1", text: "Private lyrics fixture" }] }];
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    await get("select public.save_worship_music_plan($1,0,false,$2,'Private music memo') as value", [day, JSON.stringify(songs)]);
    await db.exec("reset role; set role service_role");
    const withMusic = await read(day);
    assert.deepEqual(withMusic.source.musicTitles, ["Fixture worship song"]);
    assert.doesNotMatch(JSON.stringify(withMusic.source), /Private lyrics fixture|Private music memo|partLyrics/);
    const handoff = reconcileBulletinWorship(withMusic.draft.content, withMusic.history.entries, { musicTitles: withMusic.source.musicTitles });
    await assert.rejects(commit(3, 2, updated.source, handoff), /changed/);
    assert.deepEqual(await commit(3, 2, withMusic.source, handoff), { version: 4, revision: 3, changed: true });
    assert.equal(praise((await read(day)).draft.content).body, "Fixture worship song");
    await db.exec("reset role; set role anon");
    assert.deepEqual((await get("select public.get_public_bulletin() as value")).content, originalPublic.content);
  } finally { await db.close(); }
});
