import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("the intake action sends no identity fields for anonymous requests and reports retryable failures", async () => {
  const sent = [];
  let databaseError = null;
  const load = appModuleLoader({ mocks: {
    "@/lib/supabase/service-role": { createServiceRoleClient: () => ({ rpc: async (functionName, args) => {
      sent.push({ functionName, ...args });
      return { error: databaseError };
    } }) },
  } });
  const { submitPrayerTeamRequest } = load("src/app/prayer-request/actions.ts");
  const anonymous = { id: id(1), named: false, message: "  Example request  " };
  assert.equal((await submitPrayerTeamRequest({ ...anonymous, name: "Extra field" })).error, "pastoralPrayerInvalid");
  assert.equal((await submitPrayerTeamRequest({ ...anonymous, named: true, name: "  " })).error, "pastoralPrayerInvalid");
  assert.equal(sent.length, 0);
  assert.equal((await submitPrayerTeamRequest(anonymous)).error, undefined);
  assert.equal(sent[0].functionName, "submit_prayer_team_request");
  assert.equal(sent[0].p_name, null);
  assert.equal(sent[0].p_message, "Example request");
  assert.deepEqual(Object.keys(sent[0]).sort(), ["functionName", "p_id", "p_message", "p_name", "p_named"]);
  databaseError = { message: "intake_limit" };
  assert.equal((await submitPrayerTeamRequest(anonymous)).error, "pastoralPrayerBusy");
  databaseError = { message: "database details" };
  assert.equal((await submitPrayerTeamRequest(anonymous)).error, "pastoralPrayerFailed");
});

test("database stores anonymous requests without names and restricts inbox reads to registered owners and granted members", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const [owner, admin, regular, team, pastor] = [1, 2, 3, 4, 5].map(id);
  const intakeMigration = read("db/115_prayer_team_requests.sql");
  const ownerMigration = read("db/116_prayer_inbox_owner_access.sql");
  const grants = read("db/118_individual_permission_rpc_grants.sql");
  const schema = read("db/schema.sql");
  assert.ok(schema.includes(intakeMigration + "\n" + ownerMigration));
  const grantsStart = schema.indexOf(grants);
  assert.ok(grantsStart > schema.indexOf(ownerMigration));
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(schema.slice(0, grantsStart));
    // Reproduce the extra production grants, then replay on an already restricted DB.
    const functions = [
      "public.my_individual_permissions()",
      "public.individual_permission_overview()",
      "public.manage_individual_permission(text,uuid,text,public.member_role,uuid,text,date)",
    ];
    await db.exec(`grant execute on function ${functions.join(", ")} to service_role`);
    for (let pass = 0; pass < 2; pass++) {
      await db.exec(grants);
      for (const rpc of functions) {
        const { rows } = await db.query(`select
          has_function_privilege('anon', $1::text, 'EXECUTE') as anon,
          has_function_privilege('authenticated', $1::text, 'EXECUTE') as authenticated,
          has_function_privilege('service_role', $1::text, 'EXECUTE') as service_role`, [rpc]);
        assert.deepEqual(rows[0], { anon: false, authenticated: true, service_role: false }, rpc);
      }
    }
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    for (const [account, role] of [[owner, "owner"], [admin, "admin"], [regular, "member"], [team, "member"], [pastor, "member"]]) {
      await db.query("insert into auth.users(id) values($1)", [account]);
      await db.query("insert into public.members(id,auth_user_id,role,name,status) values($1,$1,$2,'Fixture','active')", [account, role]);
    }
    const setActor = (role, account = "") => db.exec(`reset role; set role ${role}; set request.jwt.claim.sub='${account}'`);
    const submit = (key, named, name, message) => db.query("select public.submit_prayer_team_request($1,$2,$3,$4)", [key, named, name, message]);
    const inbox = (before = null) => db.query("select * from public.read_prayer_team_requests($1)", [before]);
    const grant = (account, capability = "prayerTeam") => db.query("select public.manage_individual_permission('grant',$1,$2,'member')", [account, capability]);

    await setActor("anon");
    await assert.rejects(inbox, /permission denied/);
    await assert.rejects(() => submit(id(10), false, null, "Anon test"), /permission denied/);
    await setActor("service_role");
    await submit(id(10), false, "Must not be stored", "  Anonymous example  ");
    await submit(id(10), false, null, "Anonymous example");
    await submit(id(11), true, "  Example Name  ", "Named example");
    await assert.rejects(() => submit(id(10), false, null, "Different contents"), /invalid_request/);
    await assert.rejects(() => submit(id(12), true, "  ", "Missing name"), /invalid_request/);
    await assert.rejects(() => submit(id(12), false, null, "\t\n"), /invalid_request/);
    await assert.rejects(() => submit(id(12), false, null, "x".repeat(1201)), /invalid_request/);
    await assert.rejects(inbox, /permission denied/);
    await assert.rejects(() => db.query("select * from app_private.prayer_team_requests"), /permission denied/);

    await setActor("authenticated", admin);
    await assert.rejects(() => grant(team), /access_denied/);
    await assert.rejects(inbox, /access_denied/);
    await setActor("authenticated");
    await assert.rejects(inbox, /access_denied/);
    await setActor("authenticated", owner);
    await assert.rejects(() => db.query("select * from app_private.prayer_team_requests"), /permission denied/);
    assert.deepEqual((await db.query("select public.my_individual_permissions() as grants")).rows[0].grants, []);
    assert.deepEqual((await inbox()).rows.map(row => row.id), [id(11), id(10)]);
    await grant(team);
    await grant(pastor, "pastoral");
    await setActor("authenticated", pastor);
    await assert.rejects(inbox, /access_denied/);
    await setActor("authenticated", regular);
    await assert.rejects(inbox, /access_denied/);
    await setActor("authenticated", team);
    await assert.rejects(() => db.query("select * from app_private.prayer_team_requests"), /permission denied/);
    const accepted = (await inbox()).rows;
    assert.deepEqual(accepted.map(({ requester_name, message }) => ({ requester_name, message })), [
      { requester_name: "Example Name", message: "Named example" },
      { requester_name: null, message: "Anonymous example" },
    ]);
    assert.deepEqual((await inbox(accepted[0].id)).rows.map(row => row.id), [id(10)]);
    assert.deepEqual((await inbox(id(99))).rows, []);
    await db.exec(`reset role; insert into app_private.prayer_team_requests (id, received_at, message)
      select gen_random_uuid(), now() - interval '1 minute', 'Bounded synthetic request' from generate_series(1, 118)`);
    await setActor("service_role");
    await assert.rejects(() => submit(id(13), false, null, "New request while at the cap"), /intake_limit/);
    await submit(id(10), false, null, "Anonymous example");
    await setActor("authenticated", team);
    const firstPage = (await inbox()).rows;
    const nextPage = (await inbox(firstPage[19].id)).rows;
    assert.equal(firstPage.length, 21);
    assert.equal(nextPage[0].id, firstPage[20].id);
    const grantId = (await db.exec("reset role; select id from public.individual_permissions where capability = 'prayerTeam'")).at(-1).rows[0].id;
    await setActor("authenticated", owner);
    await db.query("select public.manage_individual_permission('revoke',$1,'prayerTeam','member',$2)", [team, grantId]);
    await setActor("authenticated", team);
    await assert.rejects(inbox, /access_denied/);
    await db.exec("reset role");
    await db.query("insert into public.deleted_auth_users(auth_user_id) values($1)", [owner]);
    await setActor("authenticated", owner);
    await assert.rejects(inbox, /access_denied/);
    await db.exec("reset role");
    await db.query("delete from public.deleted_auth_users where auth_user_id=$1", [owner]);
    await db.query("update public.members set status='inactive' where auth_user_id=$1", [owner]);
    await setActor("authenticated", owner);
    await assert.rejects(inbox, /access_denied/);
  } finally {
    await db.close();
  }
});
