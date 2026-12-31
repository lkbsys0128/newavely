import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { worshipCues, worshipCueGaps, cueEditorOrder, cueItemIds } = appModuleLoader()("src/lib/worship-cue.ts");

const custom = { id: "custom-75d13618-a241-4628-9e7f-5470e87d368c", title: "Synthetic handoff",
  seconds: 75, mic: "Mic A", screen: "Test slide", note: "Temporary cue" };
const layout = ["cueWelcome", custom, "cuePraise", "cuePrayer"];

test("one week of cue adjustments changes timing and instructions without replacing source details", () => {
  const input = {
    day: "2027-01-03", current: "2027-01-03", time: "14:00", canAds: true,
    host: "Synthetic host", songs: ["Synthetic song"],
    cueSettings: { editable: true, version: 2, edits: {
      time: "15:00",
      rows: { cuePrepare: { seconds: 180 }, cueWelcome: { seconds: 75, mic: "Test mic" },
        cuePraise: { screen: "Sample screen", note: "Sample handoff" } },
    } },
  };
  const get = title => worshipCues(input).find(cue => cue.title === title);
  assert.equal(get("cuePrepare").start, "14:57:00");
  assert.deepEqual([...get("cuePrepare").lines], ["14:57", "14:59"]);
  assert.equal(get("cueVideo").start, "15:00:00");
  assert.equal(get("cueWelcome").mic, "Test mic");
  assert.equal(get("cueWelcome").owner, "Synthetic host");
  assert.equal(get("cueAnnouncements").start, "15:01:45");
  assert.deepEqual([...get("cuePraise").lines], ["Synthetic song"]);
  assert.equal(get("cuePraise").screenText, "Sample screen");
  assert.equal(get("cuePraise").noteText, "Sample handoff");
  assert.equal(input.time, "14:00");
});

test("the saved cue order recalculates timing and omits warnings for excluded source rows", () => {
  const base = { day: "2027-01-03", current: "2027-01-03", time: "14:00", canAds: true,
    host: "Synthetic host", prayer: "Synthetic reader", songs: ["Synthetic song"], slides: { sermonSlides: false, adSlides: false } };
  const withLayout = { ...base, cueSettings: { editable: true, version: 2, edits: { layout } } };
  const cues = worshipCues(withLayout);
  assert.deepEqual(cues.map(cue => cue.id), ["cueWelcome", custom.id, "cuePraise", "cuePrayer"]);
  assert.deepEqual(cues.map(cue => cue.start), ["14:00:00","14:00:30","14:01:45","14:23:45"]);
  assert.equal(cues[1].label, custom.title);
  assert.equal(cues[1].noteText, custom.note);
  assert.equal(cues[2].lines[0], "Synthetic song");
  assert.deepEqual([...worshipCueGaps(withLayout, cues)], []);
  assert.equal(worshipCues(base).find(cue => cue.title === "cueVideo").start, "14:00:00");
  assert.equal(worshipCues({ ...withLayout, cueSettings:{ ...withLayout.cueSettings, edits:{ layout:[] } } }).length, 0);

  for (const day of ["2027-01-03", "2027-01-10"]) {
    const withClosing = { ...withLayout, day, cueSettings:{ ...withLayout.cueSettings, edits:{ layout:["cueAfter"] } } };
    const [after] = worshipCues(withClosing);
    assert.equal(after.id,"cueAfter");
    assert.equal(after.title,day === "2027-01-03" ? "cueClosing" : "cueCommunity");
  }
});

test("hidden cues keep their own slots across reordered rows, insertions and reverse restores", () => {
  const slots = ["cueWelcome",custom.id,"cuePrayer","cueVideo",...cueItemIds.filter(id=>!layout.includes(id) && id !== "cueVideo"),"cuePraise"];
  const removed = { cuePrayer:2, cueVideo:3 };
  const saved = slots.filter(id=>!(id in removed)).map(id=>id===custom.id ? custom : id);
  const editor = cueEditorOrder({ layout:saved, removed });
  assert.deepEqual([...editor.slots],slots);
  const visible = () => [...editor.slots].filter(id=>!editor.hidden.has(id));
  editor.hidden.delete("cueVideo");
  assert.deepEqual(visible().slice(0,3),["cueWelcome",custom.id,"cueVideo"]);
  editor.hidden.delete("cuePrayer");
  assert.deepEqual(visible(),slots);
  assert.deepEqual([...cueEditorOrder({layout:cueItemIds.filter(id=>!["cueVideo","cuePrayer","cueAfter"].includes(id))}).slots],[...cueItemIds]);
  assert.deepEqual([...cueEditorOrder({layout:[]}).slots],[...cueItemIds]);
  assert.equal(cueEditorOrder({layout:[]}).hidden.size,13);
});

test("a cue edit is week-scoped, version-checked and shares the existing cue access boundary", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const schema = read("db/schema.sql");
  const migration = read("db/141_worship_cue_edits.sql");
  const edits = { time: "15:00", rows: { cuePrayer: { seconds: 90, note: "Synthetic cue note" } },
    guides: { cueGuidePrayer: "Synthetic guidance" } };
  const [admin, coordinator, music, outsider, pending] = Array.from({ length: 5 }, () => crypto.randomUUID());
  const scalar = async (expr, args = []) => (await db.query("select " + expr + " as value", args)).rows[0].value;
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + id + "'");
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
    const marker = "\n-- 141_worship_cue_edits.sql";
    assert.ok(schema.includes(marker));
    assert.equal(schema.split(marker)[1].split("-- Web Push devices and delivery")[0].trim(), migration.split("end $newavely_once$;")[1].trim());
    await db.exec(schema.split(marker)[0]);
    await db.exec(migration);

    for (const [index, id] of [admin, coordinator, music, outsider, pending].entries()) {
      await db.query("insert into auth.users(id) values($1)", [id]);
      await db.query("insert into public.members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id, "Synthetic " + index, index ? "member" : "admin", index === 4 ? "new" : "active"]);
    }
    await db.query("insert into public.individual_permissions(member_id,account_id,capability,status) values($1,$1,'ministryLead','granted')",
      [coordinator]);
    await db.query("insert into app_private.worship_team_assignments values($1,'music')", [music]);
    const [prior, day, next] = await scalar("array(select (app_private.duty_sunday()+i*7)::text from generate_series(-1,1)i)");
    const cue = (sunday = day) => scalar("public.read_worship_cue($1)", [sunday]);
    const save = (version, value = edits, sunday = day) =>
      scalar("public.save_worship_cue_edits($1,$2,$3)", [sunday, version, value]);

    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await scalar("has_function_privilege($1,'public.save_worship_cue_edits(date,integer,jsonb)','execute')", [role]), role === "authenticated");
      assert.equal(await scalar("has_function_privilege($1,'app_private.read_worship_cue_materials(date)','execute')", [role]), false);
      assert.equal(await scalar("has_table_privilege($1,'app_private.worship_cue_edits','select,insert,update')", [role]), false);
    }
    for (const id of [outsider, pending]) {
      await login(id);
      await assert.rejects(cue(), /forbidden/);
      await assert.rejects(save(0), /forbidden/);
    }
    await login(admin);
    const { cueSettings } = await cue();
    assert.deepEqual(cueSettings, { edits: {}, version: 0, editable: true });
    for (const invalid of [{ rows: { cuePrayer: { seconds: -1 } } }, { rows: { cuePrayer: { owner: "New name" } } },
      { rows: { cueOther: { note: "Invalid cue" } } }, { guides: { arbitrary: "Invalid guide" } }, { time: "24:00" }]) {
      await assert.rejects(save(0, invalid), /invalid_cue/);
    }
    assert.equal((await cue(prior)).cueSettings.editable, false);
    await assert.rejects(save(0, edits, prior), /week_read_only/);
    await assert.rejects(save(0, edits, next), /week_read_only/);

    await login(coordinator);
    const { cueSettings: coordinatorSettings, ...original } = await cue();
    assert.equal(coordinatorSettings.editable, true);
    assert.equal((await save(0)).version, 1);
    assert.equal((await save(1)).version, 1);
    await assert.rejects(save(0), /changed/);
    const { cueSettings: updated, ...remaining } = await cue();
    assert.deepEqual(remaining, original);
    assert.deepEqual(updated, { edits, version: 1, editable: true });

    await login(music);
    assert.deepEqual((await cue()).cueSettings, { edits, version: 1, editable: false });
    await assert.rejects(save(1, {}), /forbidden/);

    await login(admin);
    assert.deepEqual(await save(1, {}), { edits: {}, version: 2, editable: true });
    assert.equal(await scalar("(select count(*)::int from public.audit_logs where action='worship.cue.save')"), 2);
    const audits = await scalar("(select jsonb_agg(metadata) from public.audit_logs where action='worship.cue.save')");
    assert.doesNotMatch(JSON.stringify(audits), /Synthetic cue note|Synthetic guidance/);
    await db.exec("reset role; update public.individual_permissions set status='revoked' where capability='ministryLead'");
    await login(coordinator);
    await assert.rejects(save(2), /forbidden/);

    await db.exec("reset role");
    const orderMigration = read("db/144_worship_cue_order.sql");
    assert.ok(schema.includes("\n-- 144_worship_cue_order.sql\n"+orderMigration.split("end $newavely_once$;")[1].trim()));
    await db.exec(orderMigration);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await scalar("has_function_privilege($1,'public.save_worship_cue_edits(date,integer,jsonb)','execute')", [role]), role === "authenticated");
      assert.equal(await scalar("has_function_privilege($1,'app_private.valid_worship_cue_layout(jsonb)','execute')", [role]), false);
    }
    await login(admin);
    assert.deepEqual((await cue()).cueSettings, { edits: {}, version: 2, editable: true });
    for (const invalid of [{}, ["cuePrayer","cuePrayer"], ["cueAfter","cueClosing"], [custom,custom],
      [{ ...custom, title:" " }], [{ ...custom, seconds:3601 }], [{ ...custom, owner:"No raw owner override" }],
      [...Array(33)].map((_,i) => ({ ...custom, id:"custom-75d13618-a241-4628-9e7f-"+String(i).padStart(12,"0") }))]) {
      await assert.rejects(save(2, { layout:invalid }), /invalid_cue/);
    }
    const source = await cue();
    assert.deepEqual(await save(2, { layout }), { edits:{ layout }, version:3, editable:true });
    assert.deepEqual((await cue()).cueSettings.edits.layout, layout);
    await assert.rejects(save(2, { layout:[] }), /changed/);
    await login(music);
    assert.deepEqual((await cue()).cueSettings, { edits:{ layout }, version:3, editable:false });
    await assert.rejects(save(3, { layout:[] }), /forbidden/);
    await login(admin);
    assert.deepEqual(await save(3, { time:"15:15" }), { edits:{ time:"15:15", layout }, version:4, editable:true });
    assert.deepEqual(await save(4, { layout:[] }), { edits:{ layout:[] }, version:5, editable:true });
    assert.deepEqual(await save(5, { layout:null }), { edits:{}, version:6, editable:true });
    const reopened = await cue();
    assert.deepEqual({ ...source, cueSettings:undefined }, { ...reopened, cueSettings:undefined });
    await db.exec("reset role");
    const restoreMigration = read("db/145_worship_cue_restore.sql");
    assert.ok(schema.includes("\n-- 145_worship_cue_restore.sql\n"+restoreMigration.split("end $newavely_once$;")[1].trim()));
    await db.exec(restoreMigration);
    await login(admin);
    for (const removed of [{cueWelcome:0}, {cueVideo:5}, {cueVideo:-1}, {cueVideo:"2"}, {cueVideo:1, cueEnd:1},
      {cueVideo:1.5}, {cueVideo:null}, {custom:1}, ["cueVideo"]]) {
      await assert.rejects(save(6,{layout,removed}),/invalid_cue/);
    }
    await assert.rejects(save(6,{removed:{cueVideo:0}}),/invalid_cue/);
    const positions = { layout, removed:{cueVideo:2, cuePrepare:0} };
    assert.equal((await save(6,positions)).version,7);
    const beforeRestore = (await cue()).cueSettings.edits;
    assert.deepEqual(beforeRestore,positions);
    assert.deepEqual([...cueEditorOrder(beforeRestore).slots].filter(id=>id==="cueVideo" || id==="cuePrepare" || layout.includes(id) || id===custom.id),
      ["cuePrepare","cueWelcome","cueVideo",custom.id,"cuePraise","cuePrayer"]);
    await assert.rejects(save(6,positions),/changed/);
    await login(music);
    await assert.rejects(save(7,positions),/forbidden/);
    await login(admin);
    assert.equal((await save(7,{layout})).version,7);
    assert.deepEqual((await save(7,{time:"15:15"})).edits,{...positions,time:"15:15"});
    assert.deepEqual((await save(8,{layout:null})).edits,{});
    assert.deepEqual({...await cue(),cueSettings:undefined},{...source,cueSettings:undefined});
    await db.exec("reset role");
    const assignment = read("db/147_worship_cue_assignee.sql");
    assert.ok(schema.includes("\n-- 147_worship_cue_assignee.sql\n"+assignment.split("end $newavely_once$;")[1].trim()));
    await db.exec(assignment);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await scalar("has_function_privilege($1,'app_private.valid_worship_cue_layout(jsonb)','execute')", [role]), false);
    }
    await login(admin);
    for (const assignee of ["", "person:  ", "person:a\nb", "person:"+"a".repeat(61), "role:admin", "role:constructor", "uid:abc", null, {}]) {
      await assert.rejects(save(9,{layout:[{...custom,assignee}]}),/invalid_cue/);
    }
    await assert.rejects(save(9,{rows:{cuePrayer:{assignee:"person:Synthetic guest"}}}),/invalid_cue/);
    const assigned = {layout:[{...custom,assignee:"person:Synthetic guest"}, "cuePrayer",
      {...custom,id:custom.id.slice(0,-1)+"d",assignee:"role:music"}], removed:{cueVideo:1}};
    assert.equal((await save(9,assigned)).version,10);
    assert.deepEqual((await cue()).cueSettings.edits,assigned);
    await login(music);
    assert.deepEqual((await cue()).cueSettings,{edits:assigned,version:10,editable:false});
    await assert.rejects(save(10,{layout}),/forbidden/);
    await login(admin);
    assert.equal((await save(10,{layout})).version,11);
    assert.deepEqual((await cue()).cueSettings.edits,{layout});
    assert.deepEqual({...await cue(),cueSettings:undefined},{...source,cueSettings:undefined});
    await db.exec("reset role");
    const viewMigration = read("db/154_worship_cue_views.sql");
    assert.ok(schema.includes("\n-- 154_worship_cue_views.sql\n"+viewMigration.split("end $newavely_once$;")[1].trim()));
    await db.exec(viewMigration);
    for (const role of ["anon","authenticated","service_role"])
      assert.equal(await scalar("has_function_privilege($1,'public.save_worship_cue_edits(date,integer,jsonb)','execute')",[role]),role==="authenticated");
    await login(admin);
    for (const views of [
      {"person:Synthetic guest":{}}, {"role:admin":{}}, {"lead:unknown":{}}, {"role:music":{ guide:"Use guides instead" }},
      {"role:host":{ marks:{cuePrayer:"other"} }}, {"lead:cuePrayer":{guide:"X".repeat(501)}},
      {"role:host":{ marks:{unknown:"primary"} }}, {"role:host":{ marks:null }}, {"role:host":{admin:true}}
    ]) await assert.rejects(save(11,{views}),/invalid_cue/);
    const views = {
      "role:music":{marks:{[custom.id]:"preparation",cuePraise:"none",cuePrayer:"primary"}},
      "lead:cueWelcome":{guide:"Synthetic view note",marks:{cuePrayer:"preparation"}},
    };
    const edited = {layout, views};
    assert.equal((await save(11,edited)).version,12);
    assert.deepEqual((await cue()).cueSettings.edits,edited);
    await assert.rejects(save(11,{views:{}}),/changed/);
    await login(music);
    assert.deepEqual((await cue()).cueSettings.edits,edited);
    await assert.rejects(save(12,{views:{}}),/forbidden/);
    await login(admin);
    assert.deepEqual((await save(12,{layout})).edits,edited);
    assert.deepEqual((await save(12,{layout,views:{}})).edits,{layout});
    const allAudits = await scalar("(select jsonb_agg(metadata) from public.audit_logs where action='worship.cue.save')");
    assert.doesNotMatch(JSON.stringify(allAudits), /Synthetic handoff|Temporary cue|Synthetic guest|role:music|Synthetic view note/);
  } finally {
    await db.close();
  }
});

test("the save action only sends valid, optional custom assignments through the existing RPC", async () => {
  const calls = [];
  const { saveCueSettings } = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user:{}, supabase:{ rpc:async (name,args) => {
      calls.push([name,args]);
      return { data:{ edits:args.p_edits, version:2, editable:true } };
    } } }) },
  } })("src/app/worship/cue/actions.ts");
  const input = { day:"2026-12-13", version:1 };
  for (const edits of [
    { views:{"role:admin":{}} }, { views:{"lead:cueWelcome":{marks:{ cuePraise:"anything" }}} },
    { views:{"person:Guest":{}} }, { views:{"role:host":{marks:{ other:"primary" }}} },
    { layout:[{ ...custom, assignee:"role:admin" }] },
    { layout:[{ ...custom, assignee:"person: " }] },
    { rows:{ cuePrayer:{ assignee:"person:Guest" } } },
    { layout:[{ ...custom, owner:"Guest" }] },
  ]) assert.equal(await saveCueSettings({ ...input, edits }),"invalid");
  assert.equal(calls.length,0);
  for (const entry of [custom,{ ...custom, assignee:"role:music" },{ ...custom, assignee:"person:Guest" }]) {
    const edits = { layout:["cuePrayer",entry] };
    assert.equal((await saveCueSettings({ ...input, edits })).version,2);
    assert.deepEqual(structuredClone(calls.pop()),["save_worship_cue_edits",{ p_day:input.day,p_version:1,p_edits:edits }]);
  }
});
