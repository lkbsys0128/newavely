import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const migration = read("db/103_reconcile_legacy_drift.sql");

async function loadSchema(db) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon, authenticated;`);
  await db.exec(read("test/sql/storage-fixture.sql"));
  await db.exec(read("db/schema.sql"));
}

test("119 preserves policy identities and restrictions while matching the 031 names", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const rename = read("db/119_new_family_policy_names.sql");
  const snapshot = async () => (await db.query(`
    select p.oid, to_jsonb(v) as definition
    from pg_policies v join pg_policy p on p.polname=v.policyname
    where v.schemaname='public' and v.tablename='new_family_applicants'
      and p.polrelid='public.new_family_applicants'::regclass order by v.policyname`)).rows;
  try {
    await loadSchema(db);
    const fresh = await snapshot();
    await db.exec(rename);
    assert.deepEqual(await snapshot(), fresh);
    await db.exec(read("db/031_welcome_team_new_family_policies.sql"));
    const definitions = rows => rows.map(row => row.definition);
    assert.deepEqual(definitions(await snapshot()), definitions(fresh));
    await db.exec("create policy lab_family_view on new_family_applicants as restrictive for select to authenticated using(false)");
    const expected = await snapshot();
    for (const verb of ["read", "create", "update"]) {
      await db.exec(`alter policy "owners admins and welcome can ${verb} new family applicants"
        on new_family_applicants rename to "owners and admins can ${verb} new family applicants"`);
    }
    await db.exec(rename);
    await db.exec(rename);
    assert.deepEqual(await snapshot(), expected);

    // A conflict on the last policy must roll back an earlier rename.
    await db.exec(`alter policy "owners admins and welcome can read new family applicants"
      on new_family_applicants rename to "owners and admins can read new family applicants";
      create policy "owners and admins can update new family applicants" on new_family_applicants
      for update to authenticated using(false)`);
    const duplicate = await snapshot();
    await assert.rejects(db.exec(rename), { code: "P0003" });
    assert.deepEqual(await snapshot(), duplicate);
    await db.exec(`drop policy "owners and admins can update new family applicants" on new_family_applicants;
      drop policy "owners admins and welcome can update new family applicants" on new_family_applicants`);
    const missing = await snapshot();
    await assert.rejects(db.exec(rename), { code: "P0002" });
    assert.deepEqual(await snapshot(), missing);
    await db.exec(`create policy "owners and admins can update new family applicants"
      on new_family_applicants for update to anon using(false)`);
    const wrongRole = await snapshot();
    await assert.rejects(db.exec(rename), /Unexpected new family policy/);
    assert.deepEqual(await snapshot(), wrongRole);
  } finally {
    await db.close();
  }
});

test("103 restores legacy constraints and registered-only prayer access without overwriting records", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const scalar = async sql => (await db.query(sql)).rows[0].v;
  try {
    await loadSchema(db);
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
