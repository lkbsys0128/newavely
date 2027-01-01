import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("self-service writes record audit events with existing role boundaries and no message content", { timeout: 90000 }, async t => {
  const migration = read("db/097_member_activity_audit.sql");
  const schema = read("db/schema.sql");
  const migrationStart = schema.indexOf(migration);
  assert.ok(migrationStart > 0);

  const database = new PGlite();
  const admin = "00000000-0000-4000-8000-000000000001";
  const author = "00000000-0000-4000-8000-000000000002";
  const requester = "00000000-0000-4000-8000-000000000003";
  const formerMember = "00000000-0000-4000-8000-000000000004";
  const asUser = id => database.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${id}';`);
  const setNote = message => database.query(`
    insert into public.member_status_messages (member_id, message) values ($1, $2)
    on conflict (member_id) do update set message = excluded.message, updated_at = now()
  `, [author, message]);
  const requestRestore = id => database.query(`
    update public.deleted_auth_users set restore_requested_at = now(), restore_request_note = $2
    where auth_user_id = $1
  `, [id, "Synthetic private request reason"]);

  try {
    await database.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon, authenticated;
    `);
    await database.exec(read("test/sql/storage-fixture.sql"));
    await database.exec(schema.slice(0, migrationStart));
    const auditSetup = read("db/003_audit_logs.sql");
    await database.exec(auditSetup.split("create or replace function record_audit_log")[0]);
    await database.exec(auditSetup.slice(auditSetup.indexOf('drop policy if exists "admins can read audit logs"')));
    await database.exec(`
      grant select on public.audit_logs, public.members to authenticated;
      grant select, update on public.deleted_auth_users to authenticated;
      grant select, insert, update, delete on public.member_status_messages to authenticated;
      insert into auth.users(id) values ('${admin}'), ('${author}'), ('${requester}');
      insert into public.members(id, auth_user_id, name, status, role)
      values ('${admin}', '${admin}', 'Administrator', 'active', 'admin'),
             ('${author}', '${author}', 'Note author', 'active', 'member');
      insert into public.deleted_auth_users(auth_user_id, deleted_member_id, deleted_member_name)
      values ('${requester}', '${formerMember}', 'Former member');
    `);
    await database.exec(migration);

    await asUser(author);
    assert.equal((await requestRestore(requester)).affectedRows, 0);
    await setNote("Synthetic first note");
    await setNote("Synthetic edited note");
    await setNote("Synthetic edited note");
    await database.query("delete from public.member_status_messages where member_id = $1", [author]);
    await database.query("delete from public.member_status_messages where member_id = $1", [author]);
    await assert.rejects(database.query("insert into public.member_status_messages(member_id, message) values ($1, 'denied')", [admin]), /row-level security/);
    assert.deepEqual((await database.query("select id from public.audit_logs")).rows, []);

    await asUser(requester);
    await assert.rejects(database.query("update public.deleted_auth_users set deleted_member_name = 'forged' where auth_user_id = $1", [requester]), /permission denied/);
    assert.equal((await requestRestore(requester)).affectedRows, 1);
    assert.deepEqual((await database.query("select id from public.audit_logs")).rows, []);

    await asUser(admin);
    const { rows } = await database.query(`select action, actor_member_id, actor_auth_user_id, target_id, before_data, after_data
      from public.audit_logs order by action`);
    assert.deepEqual(rows.map(log => log.action), [
      "member.restore_deleted_auth_user.request",
      "member.status_message.create",
      "member.status_message.delete",
      "member.status_message.update",
    ]);
    assert.equal(rows[0].actor_member_id, null);
    assert.equal(rows[0].actor_auth_user_id, requester);
    assert.equal(rows[0].target_id, formerMember);
    assert.equal(rows[0].after_data.name, "Former member");
    assert.ok(rows[0].after_data.restore_requested_at);
    assert.ok(rows.slice(1).every(log => log.actor_member_id === author && log.target_id === author));
    assert.doesNotMatch(JSON.stringify(rows), /Synthetic/);
    const { rows: results } = await database.query("select public.search_audit_logs_by_person('target', 'Former member', 'members') as page");
    assert.equal(results[0].page.total, 1);

    await asUser(author);
    await database.exec("begin");
    await setNote("Rolled back");
    await database.exec("rollback");
    await asUser(admin);
    assert.deepEqual((await database.query("select member_id from public.member_status_messages")).rows, []);
    assert.equal((await database.query("select count(*)::int as total from public.audit_logs")).rows[0].total, 4);
    await t.test("Role Lab permits status upserts only for the registered author", async () => {
      const grant = read("scripts/role-lab-member-status-writes.sql");
      await database.exec("reset role; revoke insert, update, delete on public.member_status_messages from authenticated");
      await assert.rejects(database.exec(grant), /provisioned Role Lab/);
      await database.exec(`
        create schema role_lab_sync;
        create table role_lab_sync.applied (version int);
        alter table auth.users add column raw_app_meta_data jsonb;
        update public.members set custom_fields = '{"role_lab":true}' where id = '${author}';
      `);
      await database.exec(read("scripts/role-lab-test-setup.sql"));
      await database.exec("alter table public.member_status_messages disable row level security");
      await assert.rejects(database.exec(grant), /self-only status policies/);
      await database.exec("alter table public.member_status_messages enable row level security");
      await asUser(author);
      await assert.rejects(setNote("Before grant"), /permission denied/);
      await database.exec("reset role");
      await database.exec(grant);
      await database.exec(grant);
      await asUser(author);
      await setNote("First");
      await setNote("Changed");
      await assert.rejects(database.query("delete from public.member_status_messages"), /permission denied/);
      await asUser(admin);
      await assert.rejects(setNote("Overwrite"), /row-level security/);
      assert.equal((await database.query("update public.member_status_messages set message = 'Overwrite'")).affectedRows, 0);
      assert.deepEqual((await database.query("select message from public.member_status_messages")).rows, [{ message: "Changed" }]);
      await asUser(requester);
      await assert.rejects(setNote("Unregistered"), /row-level security/);
      await database.exec("reset role; set role anon");
      await assert.rejects(setNote("Anonymous"), /permission denied/);
    });
  } finally {
    await database.close();
  }
});
