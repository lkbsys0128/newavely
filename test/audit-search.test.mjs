import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("audit diffs preserve removed, added, nested and false values without repeating unchanged fields", () => {
  const { changedFields } = appModuleLoader()("src/lib/audit-search.ts");
  const changes = changedFields(
    { name: "Example", flags: { active: true }, old: 1, ids: [1, 2] },
    { name: "Example", flags: { active: false }, added: null, ids: [1, 2] },
  );
  assert.deepEqual(Array.from(changes, c => c.field), ["flags.active", "old", "added"]);
  assert.equal(changes[0].after, false);
  assert.equal(changes[1].after, undefined);
  assert.equal(changes[2].after, null);
});

test("audit search actions recheck identity and reject unauthorized roles and malformed dates before querying", async () => {
  let member = null;
  let reads = 0;
  const load = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: member && { id: "account" }, supabase: {} }) },
    "@/lib/supabase/current-member-row": { readCurrentMemberRow: async () => ({ data: member }) },
    "@/lib/supabase/data": { getAuditLogs: async (_, filters, page) => { reads++; return { filters, page }; } },
  } });
  const { searchAuditLogs } = load("src/app/audit/search.ts");
  const { defaultAuditFilters: filters } = load("src/lib/audit-search.ts");
  assert.equal(await searchAuditLogs(filters, 1), null);
  for (const role of ["leader", "staff", "welcome", "assistant", "member"]) {
    member = { role, status: "active" };
    assert.equal(await searchAuditLogs(filters, 1), null);
  }
  member = { role: "owner", status: "inactive" };
  assert.equal(await searchAuditLogs(filters, 1), null);
  member = { role: "admin", status: "care" };
  assert.equal(await searchAuditLogs({ ...filters, period: "custom", start: "2026-02-29", end: "2026-03-01" }, 1), null);
  assert.equal(await searchAuditLogs({ ...filters, category: "secret" }, 1), null);
  assert.equal(await searchAuditLogs({ ...filters, scope: "secret" }, 1), null);
  assert.equal(await searchAuditLogs(filters, 0), null);
  assert.equal(reads, 0);
  assert.equal((await searchAuditLogs(filters, 2)).page, 2);
  assert.equal(reads, 1);
});

test("audit search enforces viewer rights, history, literal names, filters and Seattle day boundaries", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const schema = read("db/schema.sql");
  const migration = read("db/081_audit_search.sql");
  const scoped = read("db/082_audit_name_scope.sql");
  assert.ok(schema.includes(migration.trimEnd()));
  assert.ok(schema.trimEnd().endsWith(scoped.trimEnd()));
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(schema);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await db.exec(`grant select on public.audit_logs, public.members to authenticated;
      create policy admin_read on public.audit_logs for select to authenticated using (current_member_role() in ('owner','admin'));
      insert into auth.users(id) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,5) i;
      insert into members(id,auth_user_id,name,status,role)
      select id,id,case right(id::text,1) when '1' then 'Owner' when '2' then 'Admin' else '김예시' end,
        case right(id::text,1) when '5' then 'new' else 'active' end::member_status,
        case right(id::text,1) when '1' then 'owner' when '2' then 'admin' when '3' then 'staff' when '4' then 'member' else 'admin' end::member_role from auth.users;
      insert into audit_logs(action,target_table) select 'bulletin.publish','bulletin' from generate_series(1,101);
      insert into audit_logs(created_at,action,actor_member_id,target_table,metadata)
        select stamp::timestamptz,'attendance.toggle','00000000-0000-4000-8000-000000000002','attendance_records',
          '{"memberIds":["00000000-0000-4000-8000-000000000004"]}'
        from unnest(array['2020-03-08 07:59:59+00','2020-03-08 08:00:00+00','2020-03-09 06:59:59+00','2020-03-09 07:00:00+00']) stamp;
      insert into audit_logs(action,target_table,before_data) values('member.role.update','members','{"name":"Former"}');`);
    await db.exec(migration);
    await db.exec(scoped);
    const asUser = n => db.exec("reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000"+n+"'");
    const search = async (name="",category="all",period="all",from=null,to=null,page=1) =>
      (await db.query("select public.search_audit_logs($1,$2,$3,$4,$5,$6) as v",[name,category,period,from,to,page])).rows[0].v;
    const byName = async (scope, name, category = "all") =>
      (await db.query("select public.search_audit_logs_by_person($1,$2,$3) as v", [scope, name, category])).rows[0].v;
    await db.exec("set role anon");
    await assert.rejects(search(), /permission denied/);
    await assert.rejects(byName("actor", "Admin"), /permission denied/);
    for (const n of [3,4,5]) {
      await asUser(n);
      await assert.rejects(search(), /unavailable/);
      await assert.rejects(byName("target", "김예시"), /unavailable/);
    }
    for (const n of [1,2]) {
      await asUser(n);
      const first = await search();
      assert.equal(first.total,106);
      assert.equal(first.items.length,15);
      const second = await search("","all","all",null,null,2);
      assert.equal(new Set([...first.items,...second.items].map(l=>l.id)).size,30);
      assert.equal((await search("","all","all",null,null,1000)).page,8);
      assert.equal((await search("김예시","attendance")).total,4);
      assert.equal((await search("admIN","attendance","custom","2020-03-08","2020-03-08")).total,2);
      assert.equal((await search("former","permissions")).total,1);
      assert.equal((await byName("actor","admIN","attendance")).total,4);
      assert.equal((await byName("target","Admin")).total,0);
      assert.equal((await byName("actor","김예시")).total,0);
      assert.equal((await byName("target","김예시","attendance")).total,4);
      assert.equal((await byName("target","Former","permissions")).total,1);
      assert.equal((await byName("all","김예시")).total,4);
      assert.equal((await byName("target","")).total,106);
      await assert.rejects(byName("invalid","Admin"), /invalid filter/);
      assert.equal((await search("%")).total,0);
      assert.equal((await search("","bulletin","today")).total,101);
      await assert.rejects(search("","all","custom","2020-05-02","2020-05-01"), /invalid dates/);
    }
  } finally {
    await db.close();
  }
});
