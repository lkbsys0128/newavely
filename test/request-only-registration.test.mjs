import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const sql = readFileSync(new URL("../db/064_request_only_registration.sql", import.meta.url), "utf8");
const id = (n) => `06400000-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("first login reads only and does not create a roster member", async () => {
  const calls=[];
  const client={from(table){calls.push(table);const q={select(){return q;},eq(){return q;},maybeSingle:async()=>({data:null,error:null})};return q;}};
  const {getOrCreateCurrentMember}=appModuleLoader()("src/lib/supabase/data.ts");
  const result=await getOrCreateCurrentMember(client,{id:id(1),email:"first@example.test",name:"First"});
  assert.equal(result.id,"");assert.equal(result.status,"new");assert.equal(result.needsOnboarding,true);
  assert.deepEqual(calls,["deleted_auth_users","members"]);
});

test("registration RPC gates auth access, creates requests atomically and supports legacy accounts", {timeout:120000}, async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;create role authenticated;create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      grant usage on schema auth to authenticated,anon;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create table members(id uuid primary key default gen_random_uuid(),auth_user_id uuid unique references auth.users(id),name text,email text unique,role text,status text,custom_fields jsonb default '{}');
      create table deleted_auth_users(auth_user_id uuid);
      create table member_link_requests(id uuid primary key default gen_random_uuid(),requester_member_id uuid references members(id),target_member_id uuid,status text default 'pending',note text,created_at timestamptz default now());
      create unique index pending_request on member_link_requests(requester_member_id) where status='pending';
      create function is_registered_member() returns boolean language sql stable security definer as $$select exists(select 1 from members where auth_user_id=auth.uid() and status in ('active','care'))$$;
      create table test_audit(action text,payload jsonb);
      create function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) returns uuid language plpgsql security definer as $$begin
        if current_setting('test.fail_audit',true)='yes' then raise exception 'audit failed'; end if;
        if not exists(select 1 from members where auth_user_id=auth.uid()) then raise exception 'no actor';end if;
        insert into test_audit values($1,$5);return $3;end;$$;
      alter table members enable row level security;
      create policy insert_self on members for insert to authenticated with check(auth_user_id=auth.uid());
      grant insert,select on members to authenticated;
    `);
    await db.exec(sql);
    for(let n=1;n<=5;n++)await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)",[id(n),`user${n}@example.test`,{full_name:`Account ${n}`}]);
    await db.query("insert into members(auth_user_id,name,role,status) values($1,'Admin','admin','active'),($2,'Legacy Chanhee','member','new')",[id(1),id(3)]);
    const actor=async(n)=>{await db.exec("reset role");await db.query("select set_config('test.uid',$1,false)",[id(n)]);await db.exec("set role authenticated");};
    await actor(2);
    await assert.rejects(db.query("select * from get_unregistered_accounts()"),/관리자/);
    await assert.rejects(db.query("select request_account_registration('', $1)",[id(3)]),/관리자/);
    await assert.rejects(db.query("insert into members(auth_user_id,name,role,status) values($1,'forged','member','new')",[id(2)]),/row-level security/);
    const first=(await db.query("select request_account_registration('hello') id")).rows[0].id;
    assert.equal((await db.query("select request_account_registration('retry') id")).rows[0].id,first);
    await actor(1);
    const accounts=(await db.query("select * from get_unregistered_accounts()")).rows;
    assert.deepEqual(accounts.map(a=>a.auth_user_id).sort(),[id(3),id(4),id(5)]);
    await db.query("select request_account_registration('admin initiated',$1)",[id(3)]);
    await assert.rejects(db.query("select request_account_registration('', $1)",[id(1)]),/이미 등록/);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from members where auth_user_id=$1",[id(3)])).rows[0].n,1);
    await db.query("insert into deleted_auth_users values($1)",[id(5)]);
    await actor(1); await assert.rejects(db.query("select request_account_registration('', $1)",[id(5)]),/로그인 계정/);
    await actor(4);await db.query("select set_config('test.fail_audit','yes',false)");
    await assert.rejects(db.query("select request_account_registration('rollback')"),/audit failed/);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from members where auth_user_id=$1",[id(4)])).rows[0].n,0);
    assert.equal((await db.query("select count(*)::int n from member_link_requests")).rows[0].n,2);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from get_unregistered_accounts()"),/permission denied/);
    await assert.rejects(db.query("select request_account_registration('')"),/permission denied/);
    assert.ok(readFileSync(new URL("../db/schema.sql",import.meta.url),"utf8").includes(sql.trim()));
  } finally {await db.close();}
});
