import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const migration = read("db/135_guard_member_test_account.sql");

test("test-account guard is installed once in fresh schemas", () => {
  const schema = read("db/schema.sql");
  assert.ok(schema.includes(migration));
  assert.equal(schema.indexOf(migration), schema.lastIndexOf(migration));
  assert.ok(schema.indexOf(migration) > schema.indexOf("-- Limit draft saves to the locked plan"));
});

test("only active or care admins may change test status, including via direct SQL and definer RPCs", async () => {
  const db = new PGlite();
  const actor = Object.fromEntries(["owner","admin","careAdmin","inactiveAdmin","pendingAdmin","deletedAdmin","leader","staff","assistant","welcome","member","target"].map(k => [k,crypto.randomUUID()]));
  const login = async (key,role="authenticated") => {
    await db.exec("reset role; set role " + role + ";");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[key ? actor[key] : ""]);
  };
  const setFlag = value => db.query("update public.members set custom_fields=jsonb_set(custom_fields,'{test_account}',$1::jsonb) where id=$2",[JSON.stringify(value),actor.target]);
  const clearFlag = () => db.query("update public.members set custom_fields=custom_fields-'test_account' where id=$1",[actor.target]);
  const flag = async () => (await db.query("select custom_fields->'test_account' as flag from public.members where id=$1",[actor.target])).rows[0].flag;
  const denied = callback => assert.rejects(callback, { code:"42501" });
  try {
    // Use permissive table DML in this isolated fixture to prove the trigger is
    // independently enforced rather than relying on any particular RLS policy.
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema app_private;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated,service_role;
      create table public.members(id uuid primary key,auth_user_id uuid,name text,role text,status text,custom_fields jsonb not null default '{}');
      create table public.deleted_auth_users(auth_user_id uuid primary key);
      grant select,insert,update on public.members to anon,authenticated,service_role;`);
    for (const key of Object.keys(actor)) {
      const role = key.endsWith("Admin") ? "admin" : key === "target" ? "member" : key;
      const status = key === "careAdmin" ? "care" : key === "inactiveAdmin" ? "inactive" : key === "pendingAdmin" ? "new" : "active";
      await db.query("insert into public.members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",[actor[key],key,role,status]);
    }
    await db.query("insert into public.deleted_auth_users values($1)",[actor.deletedAdmin]);
    await db.exec(migration);
    await db.exec(`create function public.fixture_change_flag(target uuid) returns void language sql security definer set search_path='' as $$
      update public.members set custom_fields=jsonb_set(custom_fields,'{test_account}','true') where id=target $$;
      grant execute on function public.fixture_change_flag(uuid) to authenticated;`);
    for(const role of ["anon","authenticated","service_role"]){
      const res = await db.query("select has_function_privilege($1,'app_private.guard_member_test_account()','EXECUTE') as allowed",[role]);
      assert.equal(res.rows[0].allowed,false);
    }

    for (const key of ["leader","staff","assistant","welcome","member","inactiveAdmin","pendingAdmin","deletedAdmin"]) {
      await login(key);
      await denied(()=>setFlag(true));
      await denied(()=>setFlag("true"));
      await denied(()=>db.query("insert into public.members(id,name,role,status,custom_fields) values($1,'new','member','active','{\"test_account\":true}')",[crypto.randomUUID()]));
      await denied(()=>db.query("select public.fixture_change_flag($1)",[actor.target]));
      assert.equal(await flag(),null);
    }
    await login(null,"anon");
    await denied(()=>setFlag(true));
    await login(null);
    await denied(()=>setFlag(true));

    await login("member");
    const newId=crypto.randomUUID();
    await db.query("insert into public.members(id,name,role,status) values($1,'new','member','active')",[newId]);
    assert.deepEqual((await db.query("select custom_fields from public.members where id=$1",[newId])).rows[0].custom_fields,{});

    for (const key of ["owner","admin","careAdmin"]) {
      await login(key);
      await setFlag(true);
      assert.equal(await flag(),true);
      await login("member");
      await denied(clearFlag);
      await denied(()=>setFlag(false));
      await db.query("update public.members set custom_fields=custom_fields||'{\"english_name\":\"Test\"}' where id=$1",[actor.target]);
      assert.equal(await flag(),true);
      await login(key);
      await clearFlag();
      assert.equal(await flag(),null);
    }
    await login("admin");
    await db.query("select public.fixture_change_flag($1)",[actor.target]);
    assert.equal(await flag(),true);
    await clearFlag();
    await db.query("insert into public.members(id,name,role,status,custom_fields) values($1,'test','member','active','{\"test_account\":true}')",[crypto.randomUUID()]);
    await login(null,"service_role");
    await setFlag(true);
    assert.equal(await flag(),true);
    // A JWT user remains restricted even when a definer or trusted role writes.
    await login("member","service_role");
    await denied(clearFlag);
  } finally { await db.close(); }
});
