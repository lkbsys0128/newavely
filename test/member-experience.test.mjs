import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test(
  "member experience: personal editions, on-site group/prayer/worship proof, consent and revocation",
  { timeout: 120000 },
  async () => {
    const db = new PGlite();
    try {
      await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
      await db.exec(read("test/sql/storage-fixture.sql"));
      await db.exec(read("db/schema.sql"));
      await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
      const schema = read("db/schema.sql").trimEnd();
      assert.ok(schema.includes(read("db/075_member_experience.sql").trimEnd()));
      assert.ok(schema.endsWith(read("db/076_worship_self_checkin.sql").trimEnd()));
      const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
      const setup = (sql) => db.exec("reset role; " + sql);
      const query = async (sql, values) => (await db.query(sql, values)).rows[0]?.v;
      const call = async (n, op, args = {}, spoof = n) => {
        await db.exec("reset role; set role authenticated; set request.jwt.claim.sub = '" + id(n) + "'");
        const rpc = ["current", "note", "save", "delete", "recent", "archive"].includes(op)
          ? "my_sermon_notes"
          : "my_gatherings";
        return query("select public." + rpc + "($1,$2,$3,$4) v", [
          id(spoof),
          id(spoof + 100),
          op,
          JSON.stringify(args),
        ]);
      };
      const today = await query("select (now() at time zone 'America/Los_Angeles')::date::text v");
      const scope = id(50),
        source = id(60);
      await setup(`
      insert into groups(id,name) values('${scope}','A'),('${id(51)}','B');
      insert into attendance_events(id,event_date,title) values('${source}','${today}','순모임'),('${id(61)}','${today}'::date-1,'순모임');
      insert into prayer_meetings(id,event_date,entries) values('${id(62)}','${today}','[{}]');
      insert into bulletin(event_date,title,published,content) values('${today}','Edition',true,
        '{"sections":[{"title":"말씀노트","visible":true},{"title":"예배 순서","visible":true,"rows":[{"title":"말씀","body":"Test sermon"}]}]}');
    `);
      for (const [idx, role] of [
        "staff",
        "member",
        "member",
        "admin",
        "member",
        "member",
        "member",
      ].entries()) {
        await setup(`insert into auth.users(id) values('${id(idx)}');
        insert into members(id,group_id,auth_user_id,name,status,role)
        values('${id(idx + 100)}','${idx === 4 ? id(51) : scope}','${id(idx)}','Synthetic ${idx}','${idx === 5 ? "new" : "care"}','${role}')`);
      }
      await setup(`update groups set leader_member_id='${id(100)}' where id='${scope}';
      insert into attendance_records(event_id,member_id,status,note) values
      ('${source}','${id(102)}','present','keep'),('${source}','${id(103)}','excused','reason');set role anon;`);
      await assert.rejects(
        query("select public.my_gatherings(null,null,'sessions','{}') v"),
        /permission denied/,
      );
      await assert.rejects(call(1, "sessions"), /unavailable/);
      await setup("update app_private.space_policy set enabled=true");
      await assert.rejects(call(5, "sessions"), /unavailable/);
      await assert.rejects(call(3, "archive", {}, 1), /unavailable/);
      await assert.rejects(query("select * from app_private.sermon_notes"), /permission denied/);
      await assert.rejects(query("select * from app_private.shared_prayers"), /permission denied/);
      const { edition } = await call(1, "current", { date: today });
      const note = { edition, body: "my private text" };
      const { revision } = await call(1, "save", note);
      assert.ok(revision);
      assert.equal((await call(1, "save", note)).error, "conflict");
      assert.equal(await call(3, "note", note), null);
      assert.deepEqual(await call(3, "archive", { query: "private" }), []);
      assert.equal((await call(1, "archive", { query: "PRIVATE" }))[0].title, "Test sermon");
      assert.equal((await call(1, "recent"))[0].excerpt, null);
      assert.equal((await call(1, "archive", { query: "missing" })).length, 0);
      const edited = await call(1, "save", { ...note, revision, body: "edited" });
      assert.equal((await call(1, "delete", { edition, revision })).error, "conflict");
      await setup("delete from bulletin");
      const after = await call(1, "note", { edition });
      assert.equal(after.current, false);
      assert.equal(after.body, "edited");
      assert.equal((await call(1, "delete", { edition, ...edited })).ok, true);
      assert.equal(await call(1, "note", { edition }), null);

      // My group is visible even before check-in opens. Other screens do not fetch the roster.
      const myGroup = (n) => call(n, "sessions", { includeGroup: true, scope: id(51) });
      assert.equal((await call(1, "sessions")).groupMembers, undefined);
      const peers = (await myGroup(1)).groupMembers;
      assert.deepEqual(peers.map(p => p.name), [0, 1, 2, 3, 6].map(n => "Synthetic " + n));
      assert.deepEqual(peers[0], {
        name: "Synthetic 0", leader: true, self: false, avatar: { kind: "preset", preset: "default" }
      });
      assert.deepEqual(peers.filter(p => p.self).map(p => p.name), ["Synthetic 1"]);
      const leaderView = (await myGroup(0)).groupMembers;
      assert.deepEqual(leaderView.map(p => p.name), peers.map(p => p.name));
      assert.equal(leaderView[0].self, true);
      assert.deepEqual((await myGroup(4)).groupMembers.map(p => p.name), ["Synthetic 4"]);
      await setup(`update members set group_id='${scope}' where id='${id(104)}'`);
      assert.equal((await myGroup(4)).groupName, "A");
      assert.equal((await myGroup(1)).groupMembers.length, peers.length + 1);
      await setup(`update members set group_id='${id(51)}' where id='${id(104)}'`);
      assert.equal((await myGroup(4)).groupMembers.length, 1);
      await assert.rejects(myGroup(5), /unavailable/);
      assert.equal(await call(1, "open", { source, scope }), null);
      assert.equal(await call(0, "open", { source: id(61), scope }), null);
      const group = await call(0, "open", { source, scope });
      assert.ok(group.code);
      const prayer = await call(3, "open", { source: id(62) });
      assert.equal(await call(4, "check", group), null);
      for (let i = 1; i <= 5; i++)
        assert.equal(
          (await call(6, "check", { session: group.session, code: "wrong" })).error,
          i === 5 ? "limited" : "invalid",
        );
      assert.equal((await call(6, "check", group)).error, "limited");
      assert.equal((await call(3, "check", group)).error, "correction");
      assert.equal((await call(1, "check", group)).ok, true);
      assert.equal((await call(1, "check", group)).ok, true);
      assert.equal((await call(1, "history")).length, 1);
      assert.deepEqual(await call(1, "prayers", group), []);
      const topic = { session: group.session, body: "private prayer" };
      assert.equal(await call(1, "share", topic), null);
      assert.equal((await call(1, "share", { ...topic, consent: true })).ok, true);
      for (const n of [0, 2, 3, 4]) assert.equal(await call(n, "prayers", group), null);
      assert.equal(await call(1, "prayers", prayer), null);
      assert.equal((await call(2, "check", group)).ok, true);
      const [post] = await call(2, "prayers", group);
      assert.equal(post.body, topic.body);
      assert.equal(post.mine, false);
      assert.equal((await call(2, "withdraw", { ...topic, revision: post.revision })).error, "changed");
      await call(1, "withdraw", { ...topic, revision: post.revision });
      assert.deepEqual(await call(2, "prayers", group), []);
      await call(1, "share", { ...topic, consent: true });
      assert.equal((await call(0, "roster", group)).length, 2);
      await setup(`update attendance_records set status='absent' where member_id='${id(101)}';
      update attendance_records set status='present' where member_id='${id(101)}'`);
      assert.equal(await call(1, "prayers", group), null);
      assert.deepEqual(await call(2, "prayers", group), []);
      assert.equal((await call(2, "sessions")).items.find((r) => r.source === source).confirmed, true);
      await call(0, "revoke", { ...group, member: id(102) });
      assert.equal(await call(2, "prayers", group), null);
      await setup("select 1");
      assert.equal(
        await query("select note v from attendance_records where member_id=$1", [id(102)]),
        "keep",
      );
      await call(0, "cancel", group);
      assert.equal((await call(2, "sessions")).items.find((r) => r.source === source).state, "cancelled");
      assert.equal(await call(0, "check", group), null);
      assert.equal(await call(0, "rotate", prayer), null);
      const rotated = await call(3, "rotate", prayer);
      if (rotated.code !== prayer.code) assert.equal((await call(2, "check", prayer)).error, "invalid");
      prayer.code = rotated.code;
      await call(2, "check", prayer);
      await call(1, "check", prayer);
      await call(1, "share", { ...topic, session: prayer.session, consent: true });
      assert.equal((await call(2, "prayers", prayer)).length, 1);
      // Worship shares attendance records, never prayer visibility or group membership.
      const service = id(70);
      await setup(`insert into attendance_events(id,event_date,title) values
        ('${service}','${today}','주일 예배'),('${id(71)}','${today}'::date-7,'주일 예배');
        update members set group_id=null where id='${id(104)}';
        update members set custom_fields='{"test_account":true}' where id='${id(106)}';
        insert into attendance_records(event_id,member_id,status,note,checked_by_member_id) values
        ('${service}','${id(102)}','present','preserve','${id(103)}'),
        ('${service}','${id(103)}','absent','reason','${id(103)}')`);
      const services = async (n) => (await call(n, "sessions")).items.filter(s => s.kind === "worship");
      assert.equal((await myGroup(4)).groupMembers, undefined);
      assert.equal((await myGroup(1)).groupMembers.some(p => p.name === "Synthetic 6"), false);
      assert.equal((await services(3))[0].manager, true);
      assert.equal((await services(4))[0].eligible, true);
      assert.deepEqual(await services(6), []);
      for (const n of [0, 1, 4]) assert.equal(await call(n, "open", { source: service }), null);
      assert.equal(await call(3, "open", { source: id(71) }), null);
      assert.equal(await call(3, "open", { source: service, scope }), null);
      const worship = await call(3, "open", { source: service });
      assert.ok(worship.code);
      assert.equal((await call(3, "open", { source: service })).error, "changed");
      assert.equal(await call(0, "roster", worship), null);
      assert.equal(await call(0, "rotate", worship), null);
      assert.equal(await call(0, "cancel", worship), null);
      assert.equal(await call(6, "check", worship), null);
      assert.equal((await call(3, "check", worship)).error, "correction");
      assert.equal((await call(4, "check", { ...worship, code: "wrong" })).error, "invalid");
      for (const n of [0, 2, 4, 4]) {
        assert.equal((await call(n, "check", worship)).ok, true);
        assert.equal((await services(n))[0].confirmed, true);
        assert.equal((await call(n, "history")).filter(v => v.title === "주일 예배").length, 1);
        assert.equal(await call(n, "prayers", worship), null);
        assert.equal(await call(n, "share", { ...worship, consent: true, body: "forbidden" }), null);
      }
      assert.equal(await call(4, "prayers", group), null);
      assert.equal(await call(4, "prayers", prayer), null);
      assert.equal((await call(3, "roster", worship)).length, 3);
      const replacement = await call(3, "rotate", worship);
      assert.ok(replacement.code);
      assert.equal((await call(1, "check", worship)).error, "invalid");
      assert.equal((await services(4))[0].confirmed, true);
      await setup("select 1");
      assert.equal(await query("select count(*)::int v from attendance_records where event_id=$1 and status='present'", [service]), 3);
      assert.equal(await query("select note v from attendance_records where event_id=$1 and member_id=$2 and checked_by_member_id=$3", [service,id(102),id(103)]), "preserve");
      await setup(`update attendance_records set status='absent' where member_id='${id(100)}' and event_id='${service}'`);
      assert.equal((await services(0))[0].confirmed, false);
      assert.equal(await call(0, "check", worship), null);
      assert.equal((await call(3, "cancel", worship)).ok, true);
      assert.equal(await call(1, "check", { ...worship, code: replacement.code }), null);
      assert.equal((await call(4, "history")).find(v => v.title === "주일 예배").status, "present");
      await setup(
        `update members set status='inactive' where id='${id(101)}';update app_private.gatherings set closes_at=now()-interval '1 minute'`,
      );
      assert.deepEqual(await call(2, "prayers", prayer), []);
      await call(2, "share", { session: prayer.session, body: "temporary", consent: true });
      await call(2, "erase_closed");
      assert.equal((await call(2, "prayers", prayer)).length, 1);
      assert.equal(await call(4, "check", prayer), null);
      await setup("update app_private.gatherings set expires_at=now()-interval '1 minute'");
      assert.equal(await call(2, "prayers", prayer), null);
      assert.deepEqual(await call(2, "erase_closed"), { ok: true });
      await setup("select 1");
      assert.equal(
        await query("select count(*)::int v from app_private.shared_prayers where member=$1", [id(102)]),
        0,
      );
      assert.ok(
        await query("select count(*)::int v from app_private.shared_prayers where member=$1", [id(101)]),
      );
      assert.equal(
        await query(
          "select count(*)::int v from audit_logs a where a::text like '%private prayer%' or a::text like '%my private text%'",
        ),
        0,
      );
    } finally {
      await db.close();
    }
  },
);
