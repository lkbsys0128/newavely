import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { worshipCues } = appModuleLoader()("src/lib/worship-cue.ts");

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
    const section = schema.split(marker)[1].split(/\n-- \d{3}_\w+\.sql\b/)[0];
    assert.equal(section.trim(), migration.split("end $newavely_once$;")[1].trim());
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
  } finally {
    await db.close();
  }
});
