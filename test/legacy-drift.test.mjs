import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const migration = read("db/103_reconcile_legacy_drift.sql");

test("103 restores legacy constraints and registered-only prayer access without overwriting records", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const scalar = async sql => (await db.query(sql)).rows[0].v;
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon, authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    // Reproduce both old environments in a disposable database.
    await db.exec(`grant select,delete on members to authenticated;
      insert into auth.users(id) select gen_random_uuid() from generate_series(1,2);
      insert into members(auth_user_id,name,role,status) select id,id::text,'owner','active' from auth.users;
      insert into prayer_meetings(event_date,entries) values ('2020-01-01','[{"title":"test","detail":""}]');
      create policy "owners can delete members" on members for delete to authenticated using (current_member_role()='owner');
      alter policy "active members read prayer history" on prayer_meetings using (current_member_status()<>'inactive');
      grant execute on function claim_prayer_source_search() to anon;
      drop function save_prayer_generation_draft(uuid,text,jsonb);
      alter table prayer_generation_requests drop column draft;
      drop index member_link_requests_one_pending_per_requester_idx;
      drop index attendance_records_status_idx;
      update member_custom_field_definitions set label='Custom',is_sensitive=true where key='community_leader_role';`);
    const uid = await scalar("select id v from auth.users order by id limit 1");
    const pending = "insert into member_link_requests(requester_member_id) select id from members order by id limit 1";
    await db.exec(pending);
    await db.exec(migration);
    await db.exec(migration);
    assert.equal(await scalar("select count(*)::int v from member_link_requests"), 1);
    await assert.rejects(db.exec(pending), { code: "23505" });
    assert.equal(await scalar("select is_sensitive and label='Custom' v from member_custom_field_definitions where key='community_leader_role'"), true);
    assert.equal(await scalar("select to_regclass('attendance_records_status_idx') is not null v"), true);
    assert.equal(await scalar("select has_function_privilege('anon','claim_prayer_source_search()','execute') v"), false);
    assert.equal(await scalar("select has_function_privilege('authenticated','prayer_generation_public(prayer_generation_requests)','execute') v"), false);
    assert.equal(await scalar("select prayer_generation_public(jsonb_populate_record(null::prayer_generation_requests, '{\"draft\":{\"items\":1}}'))#>>'{draft,items}' v"), "1");
    assert.equal(await scalar(`select valid_prayer_additional_links('{"sourceUrl":"https://example.org","sourceModes":{"https://example.org":"external"}}') v`), true);
    assert.equal(await scalar(`select valid_prayer_additional_links('{"sourceModes":{"https://example.org":"external"}}') v`), false);
    for (const status of ["new", "inactive", "care", "active"]) {
      await db.exec(`reset role; update members set status='${status}' where auth_user_id='${uid}';
        set role authenticated; set request.jwt.claim.sub='${uid}';`);
      const allowed = status === "care" || status === "active";
      assert.equal(await scalar("select exists(select from prayer_meetings) v"), allowed);
      if (allowed) assert.equal(await scalar("select claim_prayer_source_search() v"), true);
      else await assert.rejects(db.exec("select claim_prayer_source_search()"), /활성 멤버/);
    }
    assert.equal(await scalar("with d as (delete from members where auth_user_id<>auth.uid() returning id) select count(*)::int v from d"), 0);
  } finally {
    await db.close();
  }
});
