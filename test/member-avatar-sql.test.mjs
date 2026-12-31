import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const { avatarFrames, bibleAvatars, newaveAvatars, creationAvatars, everydayAvatars, legacyAvatarPresets } = loadTsModule("../src/lib/member-avatar.ts");

test("preset avatars enforce self writes, registration, version checks and atomic audit", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222";
  const value = preset => JSON.stringify({kind:"preset",preset});
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      grant usage on schema auth to anon,authenticated;
      create table groups(id uuid primary key,name text);
      create table members(id uuid primary key,auth_user_id uuid,name text default 'Fixture',email text,group_id uuid,status text,role text,custom_fields jsonb default '{}',updated_at timestamptz);
      create table deleted_auth_users(auth_user_id uuid); grant select,update on members to authenticated;
      create table audit(action text,target uuid);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$ begin insert into public.audit values($1,$3); end $$;
      insert into members(id,auth_user_id,status,role) values('${a}','${a}','active','member'),('${b}','${b}','care','member');`);
    const sql=readFileSync(new URL("../db/069_member_avatars.sql",import.meta.url),"utf8");
    assert.doesNotMatch(sql,/storage\.(buckets|objects)/);
    await db.exec(sql);
    await db.exec(`set role authenticated; select set_config('test.uid','${a}',false);`);
    await db.query("select save_my_member_avatar($1::jsonb,null)",[value("cross")]);
    await assert.rejects(db.query("update members set custom_fields='{}' where id=$1",[a]),/Use save_my_member_avatar/);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)",[value("star")]),/avatar_conflict/);
    await db.exec(`select set_config('test.uid','${b}',false);`);
    for(const invalid of [null,{kind:"photo",path:"a.jpg"},{kind:"preset",preset:"sun"},{kind:"preset",preset:"cross",url:"https://example.com"}]) await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)",[JSON.stringify(invalid)]),/avatar_invalid/);
    await db.query("select save_my_member_avatar($1::jsonb,null)",[value("bible")]);
    const extension = readFileSync(new URL("../db/088_bible_avatar_presets.sql", import.meta.url), "utf8");
    assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").includes(extension.trimEnd()));
    await db.exec("reset role");
    await db.exec(extension);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select app_private.is_member_avatar_preset('bible-noah')"), /permission denied/);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value("bible-unknown"), value("bible")]), /avatar_invalid/);
    const directory = (await db.query("select * from get_member_profile_directory()" )).rows;
    assert.equal(directory.length,2);
    assert.deepEqual(Object.keys(directory[0]).sort(),["group_id","group_name","id","name","profile_avatar"]);
    assert.equal(directory.find(row=>row.id===a).profile_avatar.preset,"cross");
    assert.equal(directory.find(row=>row.id===b).profile_avatar.preset,"bible");
    for(const status of ["new","inactive",null]){
      await db.exec("reset role");await db.query("update members set status=$1 where id=$2",[status,b]);await db.exec("set role authenticated");
      await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)",[value("bible-noah"),value("bible")]),/avatar_forbidden/);
      await assert.rejects(db.query("select * from get_member_profile_directory()"),/directory_forbidden/);
    }
    await db.exec(`reset role; update members set status='active' where id='${b}'; insert into deleted_auth_users values('${b}'); set role authenticated;`);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)",[value("cross")]),/avatar_forbidden/);
    await db.exec(`reset role; set role anon; select set_config('test.uid','',false);`);
    await assert.rejects(db.query("select save_my_member_avatar('{}',null)"));
    await assert.rejects(db.query("select * from get_member_profile_directory()"));
    await db.exec(`reset role; select set_config('test.uid','${a}',false);`);
    for(const role of ["owner","admin","leader","staff","assistant","welcome","member"]){
      await db.query("update members set role=$1,custom_fields='{}' where id=$2",[role,a]);await db.exec("set role authenticated");
      await db.query("select save_my_member_avatar($1::jsonb,null)",[value("sprout")]);await db.exec("reset role");
    }
    assert.equal((await db.query("select count(*)::int as n from audit")).rows[0].n,9);
    await db.exec("set role authenticated");
    let previous = "sprout";
    const originalBible = bibleAvatars.slice(0, 20);
    const stories = bibleAvatars.slice(20);
    for (const { preset } of [...originalBible, ...newaveAvatars]) {
      if (preset === newaveAvatars[0].preset) {
        const expansion = readFileSync(new URL("../db/095_newave_avatar_presets.sql", import.meta.url), "utf8");
        assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").includes(expansion.trimEnd()));
        await db.exec("reset role");
        await db.exec(expansion);
        for (const old of [...legacyAvatarPresets, ...originalBible.map(item => item.preset)]) {
          assert.equal((await db.query("select app_private.is_member_avatar_preset($1) as ok", [old])).rows[0].ok, true);
        }
        await db.exec("set role authenticated");
        await assert.rejects(db.query("select app_private.is_member_avatar_preset('newave-vocal')"), /permission denied/);
        await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value("newave-unknown"),value(previous)]), /avatar_invalid/);
      }
      await db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value(preset), value(previous)]);
      const { rows } = await db.query("select profile_avatar from get_member_profile_directory() where id=$1", [a]);
      assert.deepEqual(rows[0].profile_avatar, { kind: "preset", preset });
      previous = preset;
    }
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value("bible-noah"), value("sprout")]), /avatar_conflict/);
    await assert.rejects(db.query("update members set custom_fields='{}' where id=$1", [b]), /Use save_my_member_avatar/);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from audit")).rows[0].n, 49);

    const appearance = readFileSync(new URL("../db/096_member_avatar_appearance.sql", import.meta.url), "utf8");
    assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").includes(appearance.trimEnd()));
    await db.exec(appearance);
    const migration = readFileSync(new URL("../db/160_bible_story_avatars.sql", import.meta.url), "utf8");
    const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
    assert.ok(schema.includes(migration.split("end $newavely_once$;")[1].trim()));
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[])");
    await db.exec(migration);
    for (const role of ["anon", "authenticated", "service_role"]) {
      const { rows } = await db.query("select has_function_privilege($1::name,'app_private.is_member_avatar_preset(text)','execute') as allowed", [role]);
      assert.equal(rows[0].allowed, false);
    }
    const catalog = [...legacyAvatarPresets, ...[...bibleAvatars, ...newaveAvatars, ...creationAvatars, ...everydayAvatars].map(a => a.preset)];
    const valid = catalog.flatMap(id => [id, ...avatarFrames.map(frame => id + ":" + frame)]);
    assert.equal((await db.query("select bool_and(app_private.is_member_avatar_preset(id)) as ok from unnest($1::text[]) as id", [valid])).rows[0].ok, true);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select app_private.is_member_avatar_preset('cross:bold')"), /permission denied/);
    const storedAvatar = async () => (await db.query("select profile_avatar from get_member_profile_directory() where id=$1", [a])).rows[0].profile_avatar;
    assert.deepEqual(await storedAvatar(), { kind: "preset", preset: previous });
    const newPresets = [...creationAvatars, ...everydayAvatars, ...stories];
    for (const { preset } of newPresets) {
      await db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value(preset), value(previous)]);
      assert.deepEqual(await storedAvatar(), { kind: "preset", preset });
      previous = preset;
    }
    let expected = value(previous);
    for (const frame of avatarFrames) {
      const selected = { kind: "preset", preset: `${previous}:${frame}` };
      await db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [JSON.stringify(selected), expected]);
      assert.deepEqual(await storedAvatar(), selected);
      expected = JSON.stringify(selected);
    }
    for (const invalidPreset of [`${previous}:none`, `${previous}:unknown`, `${previous}:`, `${previous}:double:`, "unknown:bold"]) {
      await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)",
        [value(invalidPreset), expected]), /avatar_invalid/);
    }
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value(previous), value(previous)]), /avatar_conflict/);
    assert.equal((await storedAvatar()).preset, `${previous}:double`);
    await db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [value(previous), expected]);
    assert.deepEqual(await storedAvatar(), { kind: "preset", preset: previous });

    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from audit")).rows[0].n,
      49 + newPresets.length + avatarFrames.length + 1);
    await db.exec(`create or replace function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$ begin raise exception 'audit_unavailable'; end $$; set role authenticated;`);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)",[value("bible-noah"),value(previous)]),/audit_unavailable/);
    await db.exec("reset role");
    assert.equal((await db.query("select custom_fields->'profile_avatar'->>'preset' as preset from members where id=$1",[a])).rows[0].preset,previous);
    assert.equal((await db.query("select custom_fields->'profile_avatar'->>'preset' as preset from members where id=$1",[b])).rows[0].preset,"bible");
  } finally { await db.close(); }
});
