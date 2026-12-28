import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("personal histories filter by calendar month and ownership while the shared board expires", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const asUser = n => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}';`);
  const rpc = async (sql, params) => (await db.query(sql, params)).rows[0].value;
  const history = (n, kind = "prayer", offset = 0, month = null) => rpc(
    "select public.my_shared_prayer_history($1,$2,$3,$4,$5) as value", [id(n), id(50 + n), kind, offset, month],
  );
  const notes = (n, kind = "all", month = null, query = "") => rpc(
    "select public.my_sermon_notes($1,$2,'filtered_archive',$3) as value",
    [id(n), id(50 + n), JSON.stringify({ kind, month, query, offset: 0 })],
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
    const migration = read("db/104_sermon_note_applications.sql").trimEnd();
    const start = schema.indexOf(migration);
    assert.ok(start > 0);
    await db.exec(schema.slice(0, start));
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
      update public.prayer_meetings set event_date=date '2019-12-31' where id=fixture_uuid(201);
      update app_private.gatherings set event_date=date '2019-12-31' where id=fixture_uuid(301);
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
      insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
        values (fixture_uuid(1),fixture_uuid(51),fixture_uuid(501),date '2019-12-31','December reflection','Private December',true),
          (fixture_uuid(1),fixture_uuid(51),fixture_uuid(502),date '2020-01-01','January reflection','Private January',true),
          (fixture_uuid(1),fixture_uuid(51),fixture_uuid(503),date '2020-01-31','January sermon','Private sermon',false),
          (fixture_uuid(1),fixture_uuid(51),fixture_uuid(504),date '2020-02-01','February sermon','Private February',false),
          (fixture_uuid(2),fixture_uuid(52),fixture_uuid(505),date '2020-01-01','Other member’s note','Private to them',true);
    `);

    await db.exec(schema.slice(start));
    await db.exec("set role anon");
    await assert.rejects(history(1), /permission denied/);
    await asUser(3);
    await assert.rejects(history(3), /unavailable/);
    await asUser(4);
    await assert.rejects(history(1), /unavailable/);
    await assert.rejects(notes(1, "reflection", "2020-01"), /unavailable/);
    assert.deepEqual(await history(4), { counts: { prayer: 0, group: 0 }, items: [], more: false });
    assert.deepEqual(await notes(4, "reflection", "2020-01"), []);
    await asUser(2);
    assert.deepEqual((await history(2)).items.map(item => item.body), ["Someone else’s topic"]);
    await asUser(1);
    await assert.rejects(history(1, "worship"), /invalid prayer history filter/);
    await assert.rejects(history(1, "prayer", 0, "2020-00"), /invalid history month/);
    await assert.rejects(notes(1, "worship", "2020-01"), /invalid note history filter/);
    await assert.rejects(notes(1, "sermon", "0000-01"), /invalid history month/);
    await assert.rejects(db.query("select * from app_private.shared_prayers"), /permission denied/);

    const first = await history(1);
    assert.deepEqual(first.counts, { prayer: 10, group: 1 });
    assert.equal(first.more, true);
    assert.deepEqual(first.items.map(item => item.body), [10, 9, 8, 7, 6, 5, 4, 3].map(n => "My topic " + n));
    assert.deepEqual(await history(1, "prayer", 8), {
      counts: first.counts, more: false,
      items: [
        { session: id(302), date: "2020-01-03", groupName: null, body: "My topic 2" },
        { session: id(301), date: "2019-12-31", groupName: null, body: "My topic 1" },
      ],
    });
    assert.equal(await gathering(1, "prayers", { session: id(310) }), null);
    assert.equal(await gathering(1, "prayers", { session: id(411) }), null);
    assert.deepEqual((await history(1, "group")).items, [
      { session: id(411), date: "2020-01-05", groupName: "Fixture group", body: "Group topic 1" },
    ]);
    assert.deepEqual(await history(1, "prayer", 0, "2019-12"), {
      counts: { prayer: 1, group: 0 }, more: false,
      items: [{ session: id(301), date: "2019-12-31", groupName: null, body: "My topic 1" }],
    });
    assert.deepEqual((await history(1, "group", 0, "2020-01")).counts, { prayer: 9, group: 1 });
    assert.deepEqual(await history(1, "prayer", 0, "2020-02"), { counts: { prayer: 0, group: 0 }, items: [], more: false });
    assert.deepEqual((await notes(1, "all", "2020-01")).map(note => note.title), ["January sermon", "January reflection"]);
    assert.deepEqual((await notes(1, "reflection", "2020-01", "private january")).map(note => note.title), ["January reflection"]);
    assert.deepEqual((await notes(1, "reflection", "2019-12")).map(note => note.title), ["December reflection"]);
    assert.deepEqual((await notes(1, "sermon", "2020-01")).map(note => note.title), ["January sermon"]);
    assert.deepEqual(await notes(1, "reflection", "2020-02"), []);
    const noteOperation = (op, args) => rpc(
      "select public.my_sermon_notes($1,$2,$3,$4) as value", [id(1), id(51), op, JSON.stringify(args)],
    );
    assert.equal(await noteOperation("note", { edition: id(505) }), null);
    const january = await noteOperation("note", { edition: id(502) });
    assert.equal(january.body, "Private January");
    const saved = await noteOperation("save", { edition: id(502), prayer: true, revision: january.revision, body: "Updated reflection" });
    assert.notEqual(saved.revision, january.revision);
    assert.equal((await notes(1, "reflection", "2020-01"))[0].excerpt, "Updated reflection");
    const applications = [{ question: "내가 할 일은?", en: "What will I do?", answer: "Private answer" }];
    assert.equal(await noteOperation("save", { edition: id(502), revision: saved.revision, body: "Memo", applications }), null);
    await db.exec(`reset role; insert into bulletin(event_date,title,published,content) values('2020-03-01','Edition',true,
      '{"sections":[{"title":"말씀노트","visible":true,"rows":[]}]}');`);
    await asUser(1);
    const { edition } = await noteOperation("current", { date: "2020-03-01" });
    const create = { edition, revision: null, body: "", applications };
    assert.equal(await noteOperation("save", { ...create, applications: [{ question: "Q", answer: " " }] }), null);
    assert.equal(await noteOperation("save", { ...create, applications: [{ question: "Q", answer: 1 }] }), null);
    const created = await noteOperation("save", create);
    assert.ok(created.revision);
    assert.deepEqual((await noteOperation("note", { edition })).applications, applications);
    assert.equal((await notes(1, "sermon", "2020-03", "private answer"))[0].excerpt, "Private answer");
    assert.deepEqual(await noteOperation("save", create), { error: "conflict" });
    const changed = await noteOperation("save", { edition, revision: created.revision, body: "Legacy client" });
    assert.deepEqual((await noteOperation("note", { edition })).applications, applications);
    await asUser(4);
    assert.equal(await rpc("select public.my_sermon_notes($1,$2,'note',$3) as value",
      [id(4),id(54),JSON.stringify({ edition })]), null);
    assert.deepEqual(await notes(4, "sermon", "2020-03", "private answer"), []);
    await asUser(1);
    assert.deepEqual(await noteOperation("delete", { edition, revision: changed.revision }), { ok: true });
    assert.equal(await noteOperation("note", { edition }), null);
    assert.deepEqual(await gathering(1, "withdraw", { session: id(411), revision: id(421) }), { ok: true });
    assert.equal((await history(1, "group")).counts.group, 0);
    assert.deepEqual(await gathering(1, "erase_closed", {}), { ok: true });
    assert.deepEqual(await history(1), { counts: { prayer: 0, group: 0 }, items: [], more: false });
    await asUser(2);
    assert.equal((await history(2)).counts.prayer, 1);

    const groupSql = read("db/125_group_prayers.sql").trimEnd();
    assert.ok(schema.includes(groupSql));
    await db.exec("reset role;");
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await rpc("select has_function_privilege($1,'public.my_group_prayers(uuid,uuid,text,jsonb)','execute') as value", [role]),
        role === "authenticated");
      assert.equal(await rpc("select has_table_privilege($1,'app_private.group_prayers','select,insert,update,delete') as value", [role]), false);
    }
    const board = (n, op = "group_prayers", args = {}) => rpc(
      "select public.my_group_prayers($1,$2,$3,$4) as value", [id(n), id(50+n), op, JSON.stringify(args)],
    );
    const share = "group_prayer_share", remove = "group_prayer_delete";
    const move = async (n, group) => db.exec(`reset role; update members set group_id=fixture_uuid(${group}) where id=fixture_uuid(${50+n});`);
    await db.exec("insert into groups(id,name) values(fixture_uuid(101),'Other'); set role anon;");
    await assert.rejects(board(1), /permission denied/);
    await move(4,101);
    await asUser(3);
    await assert.rejects(board(3), /unavailable/);
    await asUser(2);
    await assert.rejects(board(1), /unavailable/);
    await assert.rejects(db.query("select * from app_private.group_prayers"), /permission denied/);
    const { scope } = await board(2);
    const draft = { scope, consent:true, body:"No attendance required" };
    assert.equal(await board(2,share,{ ...draft, consent:false }), null);
    assert.equal(await board(2,share,{ ...draft, body:"   " }), null);
    assert.equal(await board(2,share,{ ...draft, scope:id(101) }), null);
    assert.deepEqual(await board(2,share,draft), {ok:true});
    const [mine] = (await board(2)).items;
    const target = { id:mine.id, revision:mine.revision };
    await asUser(1);
    const [visible] = (await board(1)).items;
    assert.equal(visible.body,draft.body);
    assert.equal(visible.revision,null);
    assert.equal((await history(1,"group")).items.length,0);
    assert.equal((await board(1,remove,target)).error,"changed");
    assert.equal((await board(1,share,{...draft,...target,scope:(await board(1)).scope})).error,"changed");
    await asUser(4);
    assert.deepEqual((await board(4)).items,[]);
    await move(4,100);
    await asUser(4);
    assert.deepEqual((await board(4)).items,[]);
    await move(1,101);
    await move(1,100);
    await asUser(1);
    assert.deepEqual((await board(1)).items,[]);
    await asUser(2);
    assert.ok((await board(2,share,{...draft,...target,body:"Edited"})).ok);
    assert.equal((await board(2)).items[0].until,mine.until);
    assert.equal((await board(2,remove,target)).error,"changed");
    await move(2,101);
    await asUser(2);
    assert.equal(await board(2,share,draft),null);
    assert.deepEqual((await board(2)).items,[]);
    await move(2,100);
    await asUser(2);
    assert.deepEqual((await board(2)).items,[]);
    const [retained] = (await history(2,"group")).items;
    assert.equal(retained.body,"Edited");
    assert.ok((await board(2,remove,{id:retained.session, revision:retained.groupRevision})).ok);
    assert.ok((await board(2,share,{...draft,scope:(await board(2)).scope})).ok);
    await asUser(1);
    assert.equal((await board(1)).items.length,1);
    await db.exec("reset role; update app_private.group_prayer_membership set since=now()-interval '200 hours'; update app_private.group_prayers set shared_at=now()-interval '168 hours';");
    await asUser(1);
    assert.deepEqual((await board(1)).items,[]);
    await asUser(2);
    assert.deepEqual((await board(2)).items,[]);
    const [expired] = (await history(2,"group")).items;
    assert.equal(expired.body, draft.body);
    assert.equal((await board(2,share,{...draft,scope:(await board(2)).scope,
      id:expired.session,revision:expired.groupRevision})).error,"changed");
    assert.ok((await board(2,remove,{id:expired.session,revision:expired.groupRevision})).ok);
    assert.equal((await history(2,"group")).counts.group,0);
  } finally {
    await db.close();
  }
});
