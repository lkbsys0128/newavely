import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

test("complete Newavely bootstrap creates the disabled slides queue without a live HTTP extension",async()=>{
  const db=await PGlite.create();
  try{
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;create table auth.users(id uuid primary key, email text, created_at timestamptz, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid,name text,bucket_id text);create schema extensions;`);
    await db.exec(readFileSync("db/schema.sql","utf8"));
    const check=await db.query(`select (select count(*)::int from nw_slides_v2.route) routes,
       (select count(*)::int from pg_proc where pronamespace='nw_slides_v2'::regnamespace) routines,
       (select count(*)::int from public.nw_slide_jobs_v2) jobs,
       has_table_privilege('authenticated','public.nw_slide_jobs_v2','select') member_access,
       has_table_privilege('service_role','public.nw_slide_jobs_v2','insert') server_insert`);
    assert.deepEqual(check.rows,[{routes:0,routines:10,jobs:0,member_access:false,server_insert:true}]);
  }finally{await db.close()}
});
