import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("private avatars enforce registered-only sharing, self writes, version checks and atomic audit", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";
  const path = `${a}/33333333-3333-4333-8333-333333333333.jpg`;
  try {
    await db.exec(`create role anon; create role authenticated;
      create schema auth; create schema storage;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      grant usage on schema auth,storage to anon,authenticated;
      create table members(id uuid primary key,auth_user_id uuid,status text,role text,custom_fields jsonb default '{}',updated_at timestamptz);
      create table deleted_auth_users(auth_user_id uuid);
      grant select,update on members to authenticated;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant select,insert,delete on storage.objects to authenticated;
      create table audit(action text,target uuid);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$ begin insert into public.audit values($1,$3); end $$;
      insert into members(id,auth_user_id,status,role) values('${a}','${a}','active','member'),('${b}','${b}','care','member');`);
    await db.exec(readFileSync(new URL("../db/069_member_avatars.sql", import.meta.url), "utf8"));
    assert.equal((await db.query("select public from storage.buckets")).rows[0].public, false);
    await db.exec(`set role authenticated; select set_config('test.uid','${a}',false);`);
    await db.query("insert into storage.objects values('member-avatars',$1)", [path]);
    await assert.rejects(db.query("insert into storage.objects values('member-avatars',$1)", [`${b}/33333333-3333-4333-8333-333333333333.jpg`]));
    const photo = {kind:"photo",path};
    await db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify(photo)]);
    await assert.rejects(db.query("update members set custom_fields='{}' where id=$1",[a]), /Use save_my_member_avatar/);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sun"})]), /avatar_conflict/);
    await db.exec(`select set_config('test.uid','${b}',false);`);
    assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
    assert.equal((await db.query("delete from storage.objects returning *")).rows.length, 0);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify(photo)]), /avatar_invalid/);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sun",url:"https://example.com"})]), /avatar_invalid/);
    await db.exec(`reset role; update members set status='new' where id='${b}'; set role authenticated;`);
    assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sun"})]), /avatar_forbidden/);
    for (const status of ["inactive", null]) {
      await db.exec("reset role"); await db.query("update members set status=$1 where id=$2", [status,b]); await db.exec("set role authenticated");
      assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
      await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sun"})]), /avatar_forbidden/);
    }
    await db.exec(`reset role; update members set status='active' where id='${b}'; insert into deleted_auth_users values('${b}'); set role authenticated;`);
    assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sun"})]), /avatar_forbidden/);
    await db.exec(`reset role; set role anon; select set_config('test.uid','',false);`);
    await assert.rejects(db.query("select save_my_member_avatar('{}',null)"));
    await assert.rejects(db.query("select * from storage.objects"));
    await db.exec(`reset role; select set_config('test.uid','${a}',false);`);
    assert.equal((await db.query("select count(*)::int as n from audit")).rows[0].n, 1);
    for (const role of ["owner","admin","leader","staff","assistant","welcome","member"]) {
      await db.query("update members set role=$1,custom_fields='{}' where id=$2", [role,a]);
      await db.exec("set role authenticated");
      await db.query("select save_my_member_avatar($1::jsonb,null)", [JSON.stringify({kind:"preset",preset:"sprout"})]);
      await db.exec("reset role");
    }
    await db.exec(`set role authenticated; select set_config('test.uid','${b}',false);`);
    assert.equal((await db.query("select * from storage.objects")).rows.length,0);
    await db.exec(`reset role; select set_config('test.uid','${a}',false);`);
    await db.exec(`create or replace function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$ begin raise exception 'audit_unavailable'; end $$; set role authenticated;`);
    await assert.rejects(db.query("select save_my_member_avatar($1::jsonb,$2::jsonb)", [JSON.stringify({kind:"preset",preset:"star"}),JSON.stringify({kind:"preset",preset:"sprout"})]), /audit_unavailable/);
    await db.exec("reset role");
    assert.equal((await db.query("select custom_fields->'profile_avatar'->>'preset' as preset from members where id=$1",[a])).rows[0].preset,"sprout");
  } finally { await db.close(); }
});
