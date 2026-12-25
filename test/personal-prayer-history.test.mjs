import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("personal prayer history shows an author's retained entries after expiry without reopening the group board", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const asUser = n => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}';`);
  const rpc = async (sql, params) => (await db.query(sql, params)).rows[0].value;
  const history = (n, kind = "prayer", offset = 0) => rpc(
    "select public.my_shared_prayer_history($1,$2,$3,$4) as value", [id(n), id(50 + n), kind, offset],
  );
  const gathering = (n, op, args) => rpc(
    "select public.my_gatherings($1,$2,$3,$4) as value", [id(n), id(50 + n), op, JSON.stringify(args)],
  );

  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function public.fixture_uuid(n int) returns uuid language sql immutable
        as $$select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
      grant usage on schema auth to anon,authenticated;
    `);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema = read("db/schema.sql");
    assert.ok(schema.includes(read("db/100_personal_prayer_history.sql").trimEnd()));
    await db.exec(schema);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await db.exec(`
      update app_private.space_policy set enabled=true;
      insert into public.groups(id,name) values(fixture_uuid(100),'Fixture group');
      insert into auth.users(id) select fixture_uuid(n) from generate_series(1,4) n;
      insert into public.members(id,auth_user_id,name,status,role,group_id)
        select fixture_uuid(50+n),fixture_uuid(n),'Synthetic member '||n,
          (case when n=3 then 'new' else 'active' end)::member_status,
          (case when n=4 then 'admin' else 'member' end)::member_role,fixture_uuid(100)
        from generate_series(1,4) n;
      insert into public.prayer_meetings(id,event_date,entries)
        select fixture_uuid(200+n),date '2020-01-01'+n,'[{}]' from generate_series(1,17) n;
      insert into app_private.gatherings(id,prayer_id,event_date,opened_at,closes_at,expires_at,code_hash,cancelled,prayer_sharing_closed)
        select fixture_uuid(300+n),fixture_uuid(200+n),date '2020-01-01'+n,now()-interval '10 days',
          now()-interval '9 days',now()-interval '1 day',sha256('fixture'::bytea),n=14,n=15
        from generate_series(1,17) n;
      insert into app_private.self_checkins(session_id,account,member,confirmed_at,revoked_at,self_reported)
        select fixture_uuid(300+n),fixture_uuid(1),fixture_uuid(51),now()-interval '10 days',
          case when n=13 then now() end,n=16 from generate_series(1,17) n;
      insert into app_private.shared_prayers(session_id,account,member,body,hidden,managed)
        select fixture_uuid(300+n),fixture_uuid(1),fixture_uuid(51),'My topic '||n,n=11,n=12
        from generate_series(1,17) n;
      update public.prayer_meetings set event_date=date '2020-02-01' where id=fixture_uuid(217);
      insert into app_private.self_checkins(session_id,account,member,confirmed_at)
        values(fixture_uuid(310),fixture_uuid(2),fixture_uuid(52),now()-interval '10 days');
      insert into app_private.shared_prayers(session_id,account,member,body)
        values(fixture_uuid(310),fixture_uuid(2),fixture_uuid(52),'Someone else’s topic');
      insert into public.attendance_events(id,event_date,title)
        values(fixture_uuid(401),date '2020-01-05','순모임'),(fixture_uuid(402),date '2020-01-06','순모임');
      insert into app_private.gatherings(id,event_id,group_id,event_date,opened_at,closes_at,expires_at,code_hash)
        select fixture_uuid(410+n),fixture_uuid(400+n),fixture_uuid(100),date '2020-01-04'+n,
          now()-interval '10 days',now()-interval '9 days',now()-interval '1 day',sha256('fixture'::bytea)
        from generate_series(1,2) n;
      insert into public.attendance_records(event_id,member_id,status)
        values(fixture_uuid(401),fixture_uuid(51),'present'),(fixture_uuid(402),fixture_uuid(51),'absent');
      insert into app_private.self_checkins(session_id,account,member,confirmed_at)
        select fixture_uuid(410+n),fixture_uuid(1),fixture_uuid(51),now()-interval '10 days' from generate_series(1,2) n;
      insert into app_private.shared_prayers(session_id,account,member,body,revision)
        select fixture_uuid(410+n),fixture_uuid(1),fixture_uuid(51),'Group topic '||n,fixture_uuid(420+n)
        from generate_series(1,2) n;
    `);

    await db.exec("set role anon");
    await assert.rejects(history(1), /permission denied/);
    await asUser(3);
    await assert.rejects(history(3), /unavailable/);
    await asUser(4);
    await assert.rejects(history(1), /unavailable/);
    assert.deepEqual(await history(4), { counts: { prayer: 0, group: 0 }, items: [], more: false });
    await asUser(2);
    assert.deepEqual((await history(2)).items.map(item => item.body), ["Someone else’s topic"]);
    await asUser(1);
    await assert.rejects(history(1, "worship"), /invalid prayer history filter/);
    await assert.rejects(db.query("select * from app_private.shared_prayers"), /permission denied/);

    const first = await history(1);
    assert.deepEqual(first.counts, { prayer: 10, group: 1 });
    assert.equal(first.more, true);
    assert.deepEqual(first.items.map(item => item.body), [10, 9, 8, 7, 6, 5, 4, 3].map(n => "My topic " + n));
    assert.deepEqual(await history(1, "prayer", 8), {
      counts: first.counts, more: false,
      items: [
        { session: id(302), date: "2020-01-03", groupName: null, body: "My topic 2" },
        { session: id(301), date: "2020-01-02", groupName: null, body: "My topic 1" },
      ],
    });
    assert.equal(await gathering(1, "prayers", { session: id(310) }), null);
    assert.equal(await gathering(1, "prayers", { session: id(411) }), null);
    assert.deepEqual((await history(1, "group")).items, [
      { session: id(411), date: "2020-01-05", groupName: "Fixture group", body: "Group topic 1" },
    ]);
    assert.deepEqual(await gathering(1, "withdraw", { session: id(411), revision: id(421) }), { ok: true });
    assert.equal((await history(1, "group")).counts.group, 0);
    assert.deepEqual(await gathering(1, "erase_closed", {}), { ok: true });
    assert.deepEqual(await history(1), { counts: { prayer: 0, group: 0 }, items: [], more: false });
    await asUser(2);
    assert.equal((await history(2)).counts.prayer, 1);
  } finally {
    await db.close();
  }
});
