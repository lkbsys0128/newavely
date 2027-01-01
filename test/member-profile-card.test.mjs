import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const avatar = { kind: "preset", preset: "bible-hannah:double" };
const profile = { name: "김하늘", group: "믿음순", avatar, ministries: ["찬양팀", "새가족팀"], message: "감사해요" };

test("profile lookup restricts both caller and target, rejects namesakes and projects only shared fields", { timeout: 90000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const [schema, body] = read("db/schema.sql").split("-- 161_member_profile_card.sql\n");
    const migration = read("db/161_member_profile_card.sql");
    assert.equal(body.split(/^-- \d{3}_\w+\.sql$/m)[0].trim(), migration.split("end $newavely_once$;")[1].trim());
    await db.exec(schema);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[]);");
    await db.exec(migration);
    const scalar = async (sql, params) => (await db.query(sql, params)).rows[0].v;
    const login = n => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + uuid(n) + "'");
    const lookup = (id, name = null) => scalar("select public.member_profile_card($1,$2) v", [id, name]);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await scalar("select has_function_privilege($1,'public.member_profile_card(uuid,text)','execute') v", [role]), role === "authenticated");
    }
    for (const [n, status] of ["active", "care", "new", "inactive", "active", "active", "active"].entries()) {
      await db.query("insert into auth.users(id) values($1)", [uuid(n)]);
      await db.query("insert into members(id,auth_user_id,name,status) values($1,$1,$2,$3)",
        [uuid(n), n === 1 ? profile.name : "멤버" + n, status]);
    }
    await db.query("insert into groups(id,name) values($1,$2)", [uuid(9), profile.group]);
    const custom = { profile_avatar: avatar, ministries: ["찬양팀", { note: "private" }], ministry_1: "새가족팀", secret: "private" };
    await db.query("update members set group_id=$1, custom_fields=$2, phone='private', email='private@example.org' where id=$3",
      [uuid(9), JSON.stringify(custom), uuid(1)]);
    await db.query("insert into member_status_messages(member_id,message) values($1,$2)", [uuid(1), profile.message]);
    await db.query("insert into deleted_auth_users(auth_user_id) values($1)", [uuid(4)]);
    await db.query("update members set custom_fields='{\"test_account\":true}' where id=$1", [uuid(5)]);
    await db.query("update members set email='old@merged.local' where id=$1", [uuid(6)]);
    for (const n of [2,3,4,8]) {
      await login(n);
      await assert.rejects(lookup(uuid(1)), /profile_card_forbidden/);
    }
    await login(0);
    for (const n of [2,3,4,5,6,8]) assert.equal(await lookup(uuid(n)), null);
    assert.equal(await lookup(null), null);
    assert.equal(await lookup(uuid(0), profile.name), null);
    assert.deepEqual(await lookup(null, profile.name), profile);
    await db.exec("reset role");
    await db.query("insert into members(name) values($1)", [profile.name]);
    await login(1);
    assert.equal(await lookup(null, profile.name), null);
    assert.deepEqual(await lookup(uuid(1)), profile);
    assert.deepEqual(await lookup(uuid(0)), { name: "멤버0", group: null, message: null, avatar: { kind: "preset", preset: "default" }, ministries: [] });
  } finally {
    await db.close();
  }
});

test("profile route rejects invalid, anonymous and cross-site requests, sends only one selector and never caches", async () => {
  let user = null, result = { data: { ...profile, email: "private", ministries: [...profile.ministries, "찬양팀"] } };
  const calls = [];
  const supabase = { rpc: async (name, params) => { calls.push([name, JSON.stringify(params)]); return result; } };
  const load = appModuleLoader({ mocks: { "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user, supabase }) } } });
  const { POST } = load("src/app/api/member-card/route.ts");
  const post = (body, site = "same-origin") => POST(new Request("https://example.org/api/member-card", {
    method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": site, "x-newavely": "member" },
    body: JSON.stringify(body),
  }));
  const selector = { id: uuid(1) };
  assert.equal((await post(selector)).status, 403);
  user = { id: uuid(0) };
  assert.equal((await post(selector, "cross-site")).status, 403);
  for (const invalid of [{}, { id: "bad" }, { name: "  " }, { ...selector, name: "김하늘" }]) {
    assert.equal((await post(invalid)).status, 400);
  }
  assert.equal(calls.length, 0);
  const response = await post(selector);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /private, no-store/);
  assert.deepEqual(await response.json(), profile);
  result = { data: null };
  assert.equal((await post({ name: " 김하늘 " })).status, 404);
  assert.deepEqual(calls, [["member_profile_card", JSON.stringify({ p_id: uuid(1) })],
    ["member_profile_card", JSON.stringify({ p_name: profile.name })]]);
  result = { error: { code: "42501" } };
  assert.equal((await post(selector)).status, 403);
});
