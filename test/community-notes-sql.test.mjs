import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("the community notes projection filters test accounts before its limit for every registered role", async () => {
  const database = new PGlite();
  const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
  const roles = ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"];
  const sql = readFileSync(new URL("../db/093_community_notes_visibility.sql", import.meta.url), "utf8");
  const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
  assert.ok(schema.includes(sql.trimEnd()));
  try {
    await database.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      create table public.groups(id uuid primary key, name text);
      create table public.members(id uuid primary key, auth_user_id uuid, name text, role text,
        status text, email text, group_id uuid, custom_fields jsonb);
      create table public.deleted_auth_users(auth_user_id uuid);
      create table public.member_status_messages(member_id uuid primary key references public.members(id),
        message text not null, updated_at timestamptz not null);
      create function public.is_registered_member() returns boolean language sql stable
        as $$ select exists(select 1 from public.members where auth_user_id=auth.uid() and status in ('active','care')) $$;
      insert into public.groups values ('${id(100)}','Other group');
      insert into public.members values
        ('${id(1)}',null,'Visible member','member','active',null,'${id(100)}','{"test_account":false}'),
        ('${id(2)}',null,'Visible care member','member','care',null,null,null),
        ('${id(3)}',null,'Merged placeholder','member','active','merged@merged.local',null,null),
        ('${id(4)}',null,'Inactive author','member','inactive',null,null,null),
        ('${id(5)}','${id(5)}','Pending reader','member','new',null,null,null),
        ('${id(6)}','${id(6)}','Revoked reader','member','active',null,null,null);
      insert into public.deleted_auth_users values ('${id(6)}');
      insert into public.member_status_messages values
        ('${id(1)}','Regular note','2026-12-01'), ('${id(2)}','Care note','2026-12-02'),
        ('${id(3)}','Merged note','2026-12-03'), ('${id(4)}','Inactive note','2026-12-04');
      insert into public.members
        select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
          ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
          'Synthetic test', 'member', 'active', null, null,'{"test_account":true}'
        from generate_series(200,229) n;
      insert into public.member_status_messages
        select id, 'Test note', '2026-12-23'::timestamptz from public.members where name='Synthetic test';
    `);
    await database.exec(sql);
    for (const [offset, role] of roles.entries()) {
      const viewer = id(300 + offset);
      await database.query("insert into members values ($1,$1,'Viewer',$2,'active',null,null,null)", [viewer, role]);
    }
    async function readAs(viewer, role = "authenticated") {
      await database.exec(`reset role; set role ${role}; set request.jwt.claim.sub = '${viewer ?? ""}'`);
      return (await database.query("select member_id, member_name, group_name, message from public.get_community_notes()")).rows;
    }
    for (const viewer of [...roles.map((_, i) => id(300 + i)), id(200)]) {
      assert.deepEqual(await readAs(viewer), [
        { member_id: id(2), member_name: "Visible care member", group_name: null, message: "Care note" },
        { member_id: id(1), member_name: "Visible member", group_name: "Other group", message: "Regular note" },
      ]);
    }
    for (const viewer of [id(5), id(6)]) await assert.rejects(readAs(viewer), /community_notes_forbidden/);
    await assert.rejects(readAs(null, "anon"), /permission denied/);
  } finally {
    await database.close();
  }
});
