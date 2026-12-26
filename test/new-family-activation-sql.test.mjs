import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const updatedAt = "2026-12-01T00:00:00Z";

test("newcomer graduation activates only members with a real group assignment", async () => {
  const db = new PGlite();
  const previous = read("../db/074_ministry_permissions.sql");
  const migration = read("../db/107_activate_graduated_newcomers.sql");
  assert.ok(read("../db/schema.sql").includes(migration.trimEnd()));
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create schema app_private;
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      create type public.member_status as enum ('active', 'new', 'care', 'inactive');
      create table public.groups(id uuid primary key);
      create table public.members(
        id uuid primary key default gen_random_uuid(), auth_user_id uuid unique,
        name text, email text unique, phone text, group_id uuid references public.groups(id),
        role text, status public.member_status, address text, baptism_status text,
        care_notes text, custom_fields jsonb default '{}'
      );
      create table public.deleted_auth_users(auth_user_id uuid);
      create table public.new_family_applicants(
        id uuid primary key, name text, email text, phone text, memo text, group_interest text,
        status text, converted_member_id uuid references public.members(id),
        converted_at timestamptz, updated_at timestamptz
      );
      create table public.audit_logs(
        actor_member_id uuid, actor_auth_user_id uuid, action text, target_table text,
        target_id uuid, before_data jsonb, after_data jsonb, metadata jsonb
      );
      create function public.current_member_id() returns uuid language sql stable
        as $$ select id from public.members where auth_user_id = auth.uid() $$;
      create function public.current_member_role() returns text language sql stable
        as $$ select role from public.members where id = public.current_member_id() $$;
      create function public.is_registered_member() returns boolean language sql stable
        as $$ select exists(select from public.members where id = public.current_member_id() and status in ('active','care')) $$;
      create function public.my_individual_permissions() returns text[] language sql stable
        as $$ select array[]::text[] $$;
      create function public.record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) returns void language sql as $$
        insert into public.audit_logs values (public.current_member_id(), auth.uid(), $1, $2, $3, $4, $5, $6);
      $$;
    `);
    await db.exec(previous.slice(
      previous.indexOf("create function public.convert_new_family_applicant("),
      previous.indexOf("-- Mirror the checklist roster."),
    ));
    await db.exec(migration);
    await db.exec(read("../db/105_dashboard_birthdays.sql"));
    await db.exec(`
      insert into public.groups values ('${id(10)}'), ('${id(11)}');
      insert into public.members (id, auth_user_id, name, role, status) values
        ('${id(1)}','${id(1)}','Welcome','welcome','active'),
        ('${id(2)}','${id(2)}','Viewer','member','active'),
        ('${id(3)}','${id(3)}','Pending','welcome','new'),
        ('${id(4)}','${id(4)}','Admin','admin','active'),
        ('${id(5)}',null,'Unrelated newcomer','member','new'),
        ('${id(6)}',null,'Inactive graduate','member','inactive'),
        ('${id(7)}',null,'Archived application','member','new');
      insert into public.new_family_applicants (id,name,status,updated_at,converted_member_id,converted_at) values
        ('${id(20)}','Assigned at registration','week_3','${updatedAt}',null,null),
        ('${id(21)}','Assigned after registration','week_3','${updatedAt}',null,null),
        ('${id(22)}','Inactive graduate','completed','${updatedAt}','${id(6)}','${updatedAt}'),
        ('${id(23)}','Archived application','archived','${updatedAt}','${id(7)}','${updatedAt}');
    `);
    const month = (await db.query(
      "select to_char(now() at time zone 'America/Los_Angeles', 'MM') as month",
    )).rows[0].month;
    async function actAs(actor, dbRole = "authenticated") {
      await db.exec(`reset role; set role ${dbRole}; set request.jwt.claim.sub = '${actor}';`);
    }
    async function convert(applicant, group, day) {
      const query = await db.query(
        "select public.convert_new_family_applicant($1, $2, $3, null, null, $4) as member_id",
        [applicant, group, updatedAt, JSON.stringify({ birthdate: `1997-${month}-${day}`, test_account: true })],
      );
      return query.rows[0].member_id;
    }
    async function birthdays() {
      return (await db.query("select public.get_dashboard_birthdays() as birthdays")).rows[0].birthdays.members;
    }

    await actAs(id(1), "anon");
    await assert.rejects(convert(id(20), id(10), 15), /permission denied/);
    await actAs(id(2));
    await assert.rejects(convert(id(20), id(10), 15), /access_denied/);
    await actAs(id(3));
    await assert.rejects(convert(id(20), id(10), 15), /access_denied/);

    await actAs(id(1));
    const assigned = await convert(id(20), id(10), 15);
    const deferred = await convert(id(21), null, 8);
    await assert.rejects(convert(id(20), id(10), 15), /stale_application/);

    await actAs(id(2));
    assert.deepEqual(await birthdays(), [{ name: "Assigned at registration", day: 15 }]);
    await db.exec(`reset role; set request.jwt.claim.sub='${id(4)}';`);
    assert.deepEqual((await db.query(
      "select role, status, group_id, auth_user_id from public.members where id=$1",
      [assigned],
    )).rows, [{ role: "member", status: "active", group_id: id(10), auth_user_id: null }]);
    assert.deepEqual((await db.query(
      "select status, group_id from public.members where id=$1",
      [deferred],
    )).rows, [{ status: "new", group_id: null }]);
    assert.deepEqual((await db.query(
      "select metadata->>'memberStatus' as status from public.audit_logs where action='new_family.convert_to_member' order by target_id",
    )).rows, [{ status: "active" }, { status: "new" }]);

    await db.query("update public.members set group_id=$1 where id in ($2,$3,$4,$5)", [id(10), deferred, id(5), id(6), id(7)]);
    await db.query("update public.members set group_id=$1 where id=$2", [id(11), deferred]);
    assert.deepEqual((await db.query(
      "select name,status from public.members where id in ($1,$2,$3,$4) order by name",
      [deferred, id(5), id(6), id(7)],
    )).rows, [
      { name: "Archived application", status: "new" },
      { name: "Assigned after registration", status: "active" },
      { name: "Inactive graduate", status: "inactive" },
      { name: "Unrelated newcomer", status: "new" },
    ]);
    assert.deepEqual((await db.query(
      "select actor_member_id, target_id, before_data->>'status' as before, after_data->>'status' as after from public.audit_logs where action='member.update'",
    )).rows, [{ actor_member_id: id(4), target_id: deferred, before: "new", after: "active" }]);

    await actAs(id(2));
    assert.deepEqual(await birthdays(), [
      { name: "Assigned after registration", day: 8 },
      { name: "Assigned at registration", day: 15 },
    ]);
  } finally {
    await db.close();
  }
});
