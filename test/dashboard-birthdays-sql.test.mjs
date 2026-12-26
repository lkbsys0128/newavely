import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const roles = ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"];

test("dashboard birthdays show a limited monthly list to every registered role", async () => {
  const database = new PGlite();
  const sql = read("../db/104_dashboard_birthdays.sql");
  assert.ok(read("../db/schema.sql").includes(sql.trimEnd()));
  try {
    await database.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      create table public.members(id uuid primary key, auth_user_id uuid, name text, role text,
        status text, email text, custom_fields jsonb);
      create table public.deleted_auth_users(auth_user_id uuid);
      create function public.is_registered_member() returns boolean language sql stable
        as $$ select exists(select from public.members where auth_user_id=auth.uid() and status in ('active','care')) $$;
    `);
    await database.exec(sql);
    const { rows: [{ month }] } = await database.query(
      "select extract(month from now() at time zone 'America/Los_Angeles')::integer as month",
    );
    const birthday = (day, value = month) => `1996-${String(value).padStart(2, "0")}-${day}`;
    async function addMember(number, name, {
      status = "active", role = "member", connected = true, email = null, birthdate, testAccount = false,
    } = {}) {
      const memberId = id(number);
      await database.query(
        "insert into public.members values ($1,$2,$3,$4,$5,$6,$7::jsonb)",
        [memberId, connected ? memberId : null, name, role, status, email, JSON.stringify({ birthdate, test_account: testAccount })],
      );
    }
    await addMember(1, "Later birthday", { birthdate: birthday(19) });
    await addMember(2, "Early birthday", { status: "care", connected: false, birthdate: `1996-${month}-5` });
    await addMember(3, "Merged member", { email: "old@merged.local", birthdate: birthday(15) });
    await addMember(4, "Inactive member", { status: "inactive", birthdate: birthday(10) });
    await addMember(5, "Pending member", { status: "new", birthdate: birthday(10) });
    await addMember(6, "Blocked member", { birthdate: birthday(10) });
    await addMember(7, "Other month", { birthdate: birthday(10, month === 12 ? 1 : month + 1) });
    await addMember(8, "Invalid date", { birthdate: birthday(99) });
    await addMember(9, "Test fixture", { birthdate: birthday(10), testAccount: true });
    await database.query("insert into public.deleted_auth_users values ($1)", [id(6)]);
    for (const [offset, role] of roles.entries()) await addMember(20 + offset, "Viewer", { role });

    async function readAs(viewer, databaseRole = "authenticated") {
      await database.exec(`reset role; set role ${databaseRole}; set request.jwt.claim.sub = '${viewer ?? ""}'`);
      return (await database.query("select public.get_dashboard_birthdays() as value")).rows[0].value;
    }
    for (const [offset] of roles.entries()) {
      assert.deepEqual(await readAs(id(20 + offset)), { month, members: [
        { name: "Early birthday", day: 5 },
        { name: "Later birthday", day: 19 },
      ] });
    }
    for (const viewer of [null, id(4), id(5), id(6)]) {
      await assert.rejects(readAs(viewer), /dashboard_birthdays_forbidden/);
    }
    await assert.rejects(readAs(null, "anon"), /permission denied/);
    await assert.rejects(readAs(id(20), "service_role"), /permission denied/);

    await database.exec("reset role; update public.members set custom_fields = '{}'::jsonb");
    assert.deepEqual(await readAs(id(20)), { month, members: [] });
  } finally {
    await database.close();
  }
});
