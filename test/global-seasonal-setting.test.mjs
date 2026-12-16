import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const sql = read("../db/066_global_seasonal_setting.sql");
const uid = "11111111-1111-4111-8111-111111111111";

test("global seasonal setting is public read-only and active owners alone can save with audit/version checks", { timeout: 60000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.uid',true),'')::uuid $$;
      grant usage on schema auth to anon,authenticated;
      create table members(auth_user_id uuid, role text, status text);
      create table deleted_auth_users(auth_user_id uuid);
      create table audit(before_data jsonb,after_data jsonb);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void
        language plpgsql security definer as $$ begin
        if current_setting('test.fail_audit',true)='yes' then raise exception 'audit_failed'; end if;
        insert into audit values($4,$5); end $$;
      insert into members values('${uid}','owner','active');
    `);
    await db.exec(sql);
    const readSetting = async () => (await db.query("select get_seasonal_setting() as setting")).rows[0].setting;
    const save = (preference, version) => db.query("select save_seasonal_setting($1,$2)", [preference,version]);
    const actor = async (role, status="active") => {
      await db.exec("reset role");
      await db.query("update members set role=$1,status=$2",[role,status]);
      await db.query("select set_config('test.uid',$1,false)",[uid]);
      await db.exec("set role authenticated");
    };
    await db.exec("set role anon");
    assert.deepEqual(await readSetting(), {preference:"auto",version:1});
    await assert.rejects(save("off",1), /permission denied/);
    await assert.rejects(db.query("select * from seasonal_settings"), /permission denied/);
    for (const role of ["admin","leader","staff","assistant","welcome","member"]) {
      await actor(role);
      await assert.rejects(save("off",1), /seasonal_forbidden/);
      assert.deepEqual(await readSetting(), {preference:"auto",version:1});
    }
    for (const status of ["new","inactive",null]) {
      await actor("owner",status);
      await assert.rejects(save("off",1), /seasonal_forbidden/);
    }
    await actor("owner");
    await assert.rejects(db.query("update seasonal_settings set preference='on'"), /permission denied/);
    await assert.rejects(save("invalid",1), /seasonal_invalid/);
    await assert.rejects(save(null,1), /seasonal_invalid/);
    await save("off",1);
    assert.deepEqual(await readSetting(), {preference:"off",version:2});
    await assert.rejects(save("on",1), /seasonal_conflict/);
    await actor("owner","care");
    await save("on",2);
    await db.query("select set_config('test.fail_audit','yes',false)");
    await assert.rejects(save("auto",3), /audit_failed/);
    assert.deepEqual(await readSetting(), {preference:"on",version:3});
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from audit")).rows[0].n,2);
    await db.query("insert into deleted_auth_users values($1)",[uid]);
    await actor("owner");
    await assert.rejects(save("auto",3), /seasonal_forbidden/);
    await db.exec("set role anon");
    assert.deepEqual(await readSetting(), {preference:"on",version:3});
    assert.ok(read("../db/schema.sql").includes(sql.trim()));
  } finally { await db.close(); }
});

test("global theme ignores personal storage and gates settings UI to owner", () => {
  const layout=read("../src/app/layout.tsx");
  const theme=read("../src/components/seasonal-theme.tsx");
  assert.match(layout, /canManageSeasonal=\{navRole === "owner"\}/);
  assert.match(layout, /seasonalBootstrapScript\(seasonalSetting.preference\)/);
  assert.doesNotMatch(theme, /localStorage|seasonal-theme-change/);
  const provider=read("../src/components/seasonal-setting-provider.tsx");
  assert.match(provider, /next.version >= current.version/);
  assert.match(provider, /60_000/);
  assert.match(provider, /controller\?\.abort/);
  const action=read("../src/app/seasonal-actions.ts");
  assert.match(action, /!isRegisteredMember\(member\) \|\| member\?\.role !== "owner"/);
  assert.doesNotMatch(action, /service.role/i);
  assert.match(action, /if \(error\) return[^\n]+\n\s+updateTag\(seasonalSettingTag\)/);
  const {parseSeasonalSetting}=loadTsModule("../src/lib/seasonal-setting.ts");
  for(const bad of [null, {}, {preference:"bad",version:1}, {preference:"off",version:0}])
    assert.equal(parseSeasonalSetting(bad),null);
  assert.equal(parseSeasonalSetting({preference:"off",version:3}).ready,true);
});
