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
      const schema = read("db/schema.sql").trimEnd();
      const managed = read("db/083_managed_prayer_attendance.sql").trimEnd();
      const managedStart = schema.indexOf(managed);
      assert.ok(managedStart > 0);
      // Check existing 080 data and the retired code flow before testing the migration.
      const previousSchema = schema.slice(0, managedStart).trimEnd();
      await db.exec(previousSchema);
      await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
      assert.ok(schema.includes(read("db/075_member_experience.sql").trimEnd()));
      assert.ok(schema.includes(read("db/076_worship_self_checkin.sql").trimEnd()));
      assert.ok(schema.includes(read("db/077_sunday_worship_self_checkin.sql").trimEnd()));
      assert.ok(schema.includes(read("db/078_reopen_group_checkin.sql").trimEnd()));
      assert.ok(schema.includes(read("db/079_restore_cancelled_group_checkin.sql").trimEnd()));
      assert.ok(previousSchema.includes(read("db/080_prayer_sharing.sql").trimEnd()));
      const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
      const setup = (sql) => db.exec("reset role; " + sql);
      const query = async (sql, values) => (await db.query(sql, values)).rows[0]?.v;
      const call = async (n, op, args = {}, spoof = n) => {
        await db.exec("reset role; set role authenticated; set request.jwt.claim.sub = '" + id(n) + "'");
        if (op === "reopen_group") {
          return query("select public.reopen_group_checkin($1,$2,$3) v", [id(spoof), id(spoof + 100), args.session]);
        }
        const rpc = ["current", "reflection", "note", "save", "delete", "recent", "archive"].includes(op)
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
        "assistant",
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
      const reflection = { edition: id(62), prayer: true, body: "my private text" };
      assert.equal((await call(1, "reflection", reflection)).prayer, true);
      assert.equal(await call(1, "save", { ...reflection, edition: source }), null);
      assert.ok((await call(1, "save", reflection)).revision);
      assert.equal((await call(1, "reflection", reflection)).body, reflection.body);
      assert.equal((await call(1, "archive"))[0].prayer, true);
      assert.equal((await call(3, "reflection", reflection)).body, "");
      assert.equal(await call(3, "note", reflection), null);
      assert.equal((await call(1, "save", reflection)).error, "conflict");

      // My group is visible even before check-in opens. Other screens do not fetch the roster.
      const myGroup = (n) => call(n, "sessions", { includeGroup: true, scope: id(51) });
      assert.equal((await call(1, "sessions")).groupMembers, undefined);
      const peers = (await myGroup(1)).groupMembers;
      assert.deepEqual(peers.map(p => p.name), [0, 1, 2, 3, 6, 7].map(n => "Synthetic " + n));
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
      const prayer = await call(3, "open", { source: id(62), board: true });
      for (const role of ["leader", "owner", "welcome", "member"]) {
        await setup(`update members set role='${role}' where id='${id(106)}'`);
        const entry = (await call(6, "sessions")).items.find(s => s.kind === "prayer");
        assert.equal(entry.board, true);
        assert.equal(entry.manager, role === "leader" || role === "owner");
        assert.equal(await call(6, "board", prayer), null);
        assert.equal(await call(6, "cancel", prayer), null);
      }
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
      // A renewed window stays on the same gathering and never regrants revoked access.
      assert.equal(await call(0, "reopen_group", group), null);
      assert.equal(await call(3, "reopen_group", prayer), null);
      await setup(`update app_private.gatherings
        set opened_at=now()-interval '2 hours', closes_at=now()-interval '1 minute', expires_at=now()+interval '1 day'
        where id='${group.session}';
        update members set role='staff' where id='${id(104)}';
        update groups set leader_member_id='${id(104)}' where id='${id(51)}';`);
      const sharingDeadline = await query("select expires_at::text v from app_private.gatherings where id=$1", [group.session]);
      assert.equal((await call(0, "sessions")).items.find((r) => r.session === group.session).state, "closed");
      for (const n of [1, 3, 4, 7]) assert.equal(await call(n, "reopen_group", group), null);
      await assert.rejects(call(5, "reopen_group", group), /unavailable/);
      await assert.rejects(call(7, "reopen_group", group, 0), /unavailable/);
      const renewed = await call(0, "reopen_group", group);
      assert.equal(renewed.session, group.session);
      assert.match(renewed.code, /^[0-9A-F]{6}$/);
      assert.notEqual(renewed.code, group.code);
      assert.equal(await call(0, "reopen_group", group), null);
      assert.equal((await call(7, "check", group)).error, "invalid");
      assert.equal((await call(7, "check", renewed)).ok, true);
      assert.equal((await call(6, "check", renewed)).error, "limited");
      assert.equal((await call(2, "sessions")).items.find((r) => r.session === group.session).state, "revoked");
      assert.equal(await call(2, "prayers", renewed), null);
      await setup("select 1");
      assert.equal(await query("select expires_at::text v from app_private.gatherings where id=$1", [group.session]), sharingDeadline);
      assert.equal(await query(`select closes_at > now() and closes_at <= least(now() + interval '90 minutes',
        ('${today}'::date+1)::timestamp at time zone 'America/Los_Angeles') v from app_private.gatherings where id=$1`,
        [group.session]), true);
      assert.equal(await query("select count(*)::int v from audit_logs where action='checkin.reopen'"), 1);
      // Restoring an accidental cancellation enables attendance management without republishing prayers.
      assert.equal((await call(7, "share", { ...topic, consent: true })).ok, true);
      assert.equal((await call(7, "prayers", renewed)).length, 1);
      assert.equal(await call(0, "restore_group", renewed), null);
      await call(0, "cancel", group);
      const sessionFor = async (viewer) => (await call(viewer, "sessions")).items.find((r) => r.session === group.session);
      assert.equal((await sessionFor(2)).state, "cancelled");
      assert.equal((await sessionFor(0)).restoreAvailable, true);
      assert.equal((await sessionFor(7)).restoreAvailable, false);
      assert.equal(await call(0, "check", group), null);
      assert.equal(await call(0, "reopen_group", group), null);
      for (const n of [1, 3, 4, 7]) assert.equal(await call(n, "restore_group", group), null);
      await assert.rejects(call(5, "restore_group", group), /unavailable/);
      await assert.rejects(call(7, "restore_group", group, 0), /unavailable/);
      assert.equal(await call(3, "restore_group", prayer), null);
      const pastSession = id(90);
      await setup(`insert into app_private.gatherings
        (id,event_id,group_id,event_date,opened_at,closes_at,expires_at,cancelled,code_hash)
        values('${pastSession}','${id(61)}','${scope}','${today}'::date-1,now()-interval '1 day',
          now()-interval '12 hours',now()+interval '1 day',true,sha256('former'::bytea))`);
      assert.equal(await call(0, "restore_group", { session: pastSession }), null);
      await setup(`alter table public.audit_logs add constraint fixture_reject_restore
        check (action <> 'checkin.cancel_corrected')`);
      await assert.rejects(call(0, "restore_group", group), /fixture_reject_restore/);
      assert.equal((await sessionFor(0)).state, "cancelled");
      await setup("alter table public.audit_logs drop constraint fixture_reject_restore");
      assert.deepEqual(await call(0, "restore_group", group), { ok: true });
      assert.equal(await call(0, "restore_group", group), null);
      const restored = await sessionFor(0);
      assert.equal(restored.state, "closed");
      assert.equal(restored.attendanceClosed, true);
      assert.equal(restored.sharingClosed, true);
      assert.equal(restored.restoreAvailable, false);
      assert.equal(await call(0, "check", renewed), null);
      assert.equal((await sessionFor(7)).confirmed, true);
      assert.equal((await call(0, "roster", group)).length, 1);
      assert.equal(await call(7, "prayers", group), null);
      assert.equal(await call(7, "share", { ...topic, consent: true }), null);
      const reopened = await call(0, "reopen_group", group);
      assert.equal(reopened.session, group.session);
      assert.notEqual(reopened.code, renewed.code);
      assert.equal((await call(0, "check", renewed)).error, "invalid");
      assert.equal((await call(0, "check", reopened)).ok, true);
      assert.equal((await sessionFor(2)).state, "revoked");
      assert.equal(await call(0, "prayers", group), null);
      assert.equal(await call(0, "share", { ...topic, consent: true }), null);
      await setup("select 1");
      assert.equal(await query("select count(*)::int v from public.audit_logs where action='checkin.cancel_corrected'"), 1);
      assert.equal(await query("select expires_at::text v from app_private.gatherings where id=$1", [group.session]), sharingDeadline);
      const ownSharingCount = () => query("select count(*)::int v from app_private.shared_prayers where session_id=$1 and member=$2", [group.session, id(107)]);
      assert.equal(await ownSharingCount(), 1);
      assert.deepEqual(await call(7, "erase_closed"), { ok: true });
      await setup("select 1");
      assert.equal(await ownSharingCount(), 0);
      const otherGroup = await call(4, "open", { source, scope: id(51) });
      await call(4, "cancel", otherGroup);
      assert.equal(await call(0, "restore_group", otherGroup), null);
      assert.deepEqual(await call(4, "restore_group", otherGroup), { ok: true });
      assert.ok((await call(4, "reopen_group", otherGroup)).code);
      assert.ok((await call(0, "rotate", prayer)).code);
      assert.equal(await call(7, "rotate", prayer), null);
      const rotated = await call(3, "rotate", prayer);
      if (rotated.code !== prayer.code) assert.equal((await call(2, "check", prayer)).error, "invalid");
      prayer.code = rotated.code;
      await call(2, "check", prayer);
      await call(1, "check", prayer);
      await call(1, "share", { ...topic, session: prayer.session, consent: true });
      assert.equal((await call(2, "prayers", prayer)).length, 1);
      const writeFor = { ...prayer, member: id(101), body: "private prayer edited", consent: true };
      assert.equal(await call(3, "board", prayer), null);
      for (const n of [2,3]) assert.equal(await call(n, "share_for", writeFor), null);
      assert.equal(await call(2, "candidates", { ...prayer, query: "Synthetic" }), null);
      const participants = await call(2, "board", prayer);
      assert.equal(participants.length, 2);
      assert.ok(participants.every(p => !p.member && !p.account));
      assert.equal(participants[0].body, null);
      const person = { ...prayer, member: id(107) };
      for (const n of [100,105]) assert.equal(await call(0, "confirm_prayer", { ...prayer, member: id(n) }), null);
      assert.equal((await call(0, "candidates", { ...prayer, query: "Synthetic 7" }))[0].member, id(107));
      assert.ok((await call(0, "confirm_prayer", person)).ok);
      assert.equal((await call(7, "board", prayer)).length, 3);
      await call(0, "check", prayer);
      const target = (await call(0, "board", prayer)).find(p => p.member === id(101));
      assert.equal((await call(0, "share_for", writeFor)).error, "changed");
      assert.equal(await call(0, "share_for", { ...writeFor, member: id(104) }), null);
      assert.equal(await call(0, "share_for", { ...writeFor, revision: target.revision, consent: false }), null);
      assert.ok((await call(0, "share_for", { ...writeFor, revision: target.revision })).ok);
      assert.equal((await call(1, "board", prayer))[0].managed, true);
      const own = (await call(1, "board", prayer))[0];
      assert.ok((await call(1, "share", { ...writeFor, revision: own.revision, body: "private prayer by author" })).ok);
      assert.equal((await call(1, "board", prayer))[0].managed, false);
      assert.ok((await call(0, "share_for", { ...writeFor, ...person })).ok);
      assert.ok((await call(3, "revoke", person)).ok);
      assert.equal(await call(7, "board", prayer), null);
      assert.equal(await call(7, "check", prayer), null);
      await call(3, "confirm_prayer", person);
      assert.equal((await call(7, "board", prayer))[0].body, null);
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
      assert.equal(await call(0, "board", prayer), null);
      assert.equal(await call(0, "share_for", writeFor), null);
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

test("prayer attendance is available after saving and can only be recorded by administrators or meeting delegates", async () => {
  const db = new PGlite();
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const setup = sql => db.exec("reset role; " + sql);
  const query = async (sql, values = []) => (await db.query(sql, values)).rows[0].v;
  const signedIn = n => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id(n)}'`);
  const call = async (n, op, args, rpc = "my_prayer_attendance") => {
    await signedIn(n);
    return query(`select public.${rpc}($1,$2,$3,$4) v`, [id(n), id(100 + n), op, JSON.stringify(args)]);
  };
  const gathering = (n, op, args = {}) => call(n, op, args, "my_gatherings");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const migration = read("db/083_managed_prayer_attendance.sql").trimEnd();
    const schema = read("db/schema.sql").trimEnd();
    const managedStart = schema.indexOf(migration);
    assert.ok(managedStart > 0 && managedStart < schema.indexOf(read("db/084_weekly_worship.sql").trimEnd()));
    await db.exec(schema.slice(0, managedStart));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    await setup(`update app_private.space_policy set enabled=true;
      insert into public.groups (id,name) values ('${id(30)}','Fixture group');`);
    for (const [n, role] of [[1, "admin"], [2, "member"], [3, "member"], [4, "staff"], [5, "member"], [6, "member"], [7, "member"], [8, "member"], [9, "owner"]]) {
      await setup(`insert into auth.users(id) values('${id(n)}');
        insert into public.members(id,auth_user_id,name,role,status,group_id,custom_fields)
        values('${id(n + 100)}',${n === 5 ? "null" : `'${id(n)}'`},'Person ${n}','${role}',
          '${n === 6 ? "new" : "active"}','${id(30)}','${n === 7 ? '{"test_account":true}' : '{}'}');`);
    }
    const today = "(now() at time zone 'America/Los_Angeles')::date";
    await signedIn(1);
    const save = day => query(`select public.save_prayer_meeting(null,0,${day},'[{"title":"기도","detail":"시작기도"}]') v`);
    const legacy = (await save(today)).id;
    const legacyCode = await gathering(1, "open", { source: legacy, board: true });
    assert.equal((await gathering(3, "check", legacyCode)).ok, true);
    await signedIn(1);
    const future = (await save(`${today}+1`)).id;
    await setup(migration);

    const run = (person, op, args = {}, prayer = future) => call(person, "prayer_attendance_" + op, { prayer, ...args });
    const member = n => ({ member: id(100 + n) });
    assert.equal((await run(3, "view", {}, legacy)).confirmed, true);
    assert.equal(await gathering(4, "check", legacyCode), null);
    assert.equal(await gathering(1, "rotate", legacyCode), null);
    assert.equal(await gathering(1, "cancel", legacyCode), null);
    assert.equal(await gathering(1, "open", { source: future, board: true }), null);
    assert.equal(await gathering(1, "confirm_prayer", { ...legacyCode, ...member(4) }), null);
    assert.ok((await gathering(3, "sessions", { includeUpcomingPrayers: true })).items.some(x => x.source === future));
    assert.deepEqual(await run(2, "view"), {
      date: await query(`select (${today}+1)::text v`), upcoming: true, canAssign: false, canRecord: false,
      cancelled: false, confirmed: false, canShare: false, roster: null, delegates: null,
    });
    assert.equal(await run(2, "grant", member(4)), null);
    assert.equal(await run(4, "find", { purpose: "attendance", query: "Person" }, legacy), null);
    for (const n of [1, 5, 6, 7]) assert.equal(await run(1, "grant", member(n)), null);
    assert.equal((await run(1, "grant", member(2))).ok, true);
    assert.equal((await run(1, "view")).delegates[0].id, id(102));
    assert.equal(await run(1, "mark", member(8)), null);
    assert.equal(await run(2, "mark", member(8), legacy), null);
    await assert.rejects(run(6, "view"), /unavailable/);
    await assert.rejects(query("select * from app_private.prayer_attendance_delegates v"), /permission denied/);
    await setup(`update public.prayer_meetings set event_date=${today}-1 where id='${legacy}';
      update public.prayer_meetings set event_date=${today} where id='${future}';`);

    assert.equal((await run(9, "view")).canRecord, true);
    assert.deepEqual(await run(9, "find", { purpose: "attendance", query: "Person 9" }), []);
    assert.equal(await run(9, "mark", member(9)), null);
    assert.deepEqual((await run(2, "find", { purpose: "attendance", query: "Person 9" })).map(p => p.id), [id(109)]);
    assert.equal((await run(2, "mark", member(9))).ok, true);
    assert.equal((await run(9, "view")).confirmed, true);

    assert.equal((await run(2, "view")).canRecord, true);
    assert.equal((await run(2, "view")).delegates, null);
    assert.equal(await run(2, "grant", member(3)), null);
    assert.equal(await run(2, "mark", member(2)), null);
    assert.equal(await run(4, "mark", member(3)), null);
    const candidates = await run(2, "find", { purpose: "attendance", query: "Person" });
    assert.ok(candidates.some(p => p.id === id(105)));
    assert.ok(candidates.every(p => ![id(106), id(107)].includes(p.id)));
    assert.equal((await run(2, "mark", member(3))).ok, true);
    assert.equal(await call(2, null, { prayer: future, ...member(3) }), null);
    assert.equal((await run(3, "view")).confirmed, true);
    assert.equal((await run(2, "mark", member(5))).ok, true);
    assert.equal((await run(2, "mark", member(5))).ok, true);
    assert.deepEqual((await run(1, "view")).roster.map(p => p.id), [id(103), id(105), id(109)]);
    assert.equal((await run(3, "view")).canShare, true);
    const session = (await gathering(3, "sessions")).items.find(p => p.source === future).session;
    assert.equal(await gathering(2, "board", { session }), null);
    assert.equal((await gathering(3, "share", { session, body: "Private fixture text", consent: true })).ok, true);
    assert.equal((await run(2, "remove", member(3))).ok, true);
    assert.equal(await gathering(3, "board", { session }), null);
    assert.equal((await run(1, "mark", member(3))).ok, true);
    assert.equal((await gathering(3, "board", { session }))[0].body, null);
    assert.equal((await run(1, "revoke", member(2))).ok, true);
    assert.equal(await run(2, "remove", member(3)), null);
    assert.equal((await run(2, "view")).roster, null);
    assert.equal((await run(1, "grant", member(2))).ok, true);
    await setup(`update public.members set auth_user_id=null where id='${id(108)}';
      update public.members set auth_user_id='${id(8)}' where id='${id(102)}';`);
    await signedIn(8);
    assert.equal((await query("select public.my_prayer_attendance($1,$2,'prayer_attendance_view',$3) v",
      [id(8), id(102), JSON.stringify({ prayer: future })])).canRecord, false);
    await setup("select 1");
    assert.equal(await query("select count(*)::int v from public.audit_logs where action='permission.prayer_attendance.grant'"), 2);
    assert.equal(await query("select count(*)::int v from public.audit_logs where action='permission.prayer_attendance.revoke'"), 1);
    assert.equal(await query("select count(*)::int v from public.audit_logs where action='checkin.revoke'"), 1);
    await setup(`grant select on public.audit_logs, public.members to authenticated;
      create policy admin_read on public.audit_logs for select to authenticated using (current_member_role() in ('owner','admin'));`);
    await signedIn(1);
    const audit = await query("select public.search_audit_logs('Person 2','permissions') v");
    assert.equal(audit.total, 3);
    const scoped = (scope, name) => query(
      "select public.search_audit_logs_by_person($1,$2,'permissions') v", [scope, name]);
    assert.equal((await scoped("actor", "Person 1")).total, 3);
    assert.equal((await scoped("target", "Person 2")).total, 3);
    assert.equal((await scoped("actor", "Person 2")).total, 0);

    const selfMigration = read("db/086_prayer_attendance_self_check.sql").trimEnd();
    const dateMigration = read("db/087_prayer_attendance_dates.sql").trimEnd();
    assert.ok(schema.includes(selfMigration + "\n\n" + dateMigration));
    await db.exec("reset role");
    await db.transaction(tx => tx.exec(selfMigration));
    await db.transaction(tx => tx.exec(dateMigration));
    const dates = async (n, target = null) => {
      await signedIn(n);
      return query("select public.prayer_attendance_dates($1,$2,$3) v",
        [id(n), id(100 + n), target === null ? null : id(100 + target)]);
    };
    const day = await query(`select (${today})::text v`);
    assert.deepEqual((await dates(1)).map(row => row.prayer), [future, legacy]);
    assert.deepEqual(await dates(3, 3), [{ date: day, selfReported: false }]);
    assert.deepEqual(await dates(1, 5), [{ date: day, selfReported: false }]);
    assert.deepEqual(await dates(9, 3), await dates(3, 3));
    assert.equal(await dates(3, 9), null);
    assert.equal(await dates(4), null);
    await assert.rejects(dates(6, 6), /unavailable/);
    assert.equal((await run(1, "remove", member(3))).ok, true);
    assert.deepEqual(await dates(3, 3), []);
    assert.equal(await gathering(3, "board", { session }), null);

    assert.equal((await run(9, "view")).canShare, true);
    assert.equal((await run(9, "self")).ok, true);
    assert.equal((await run(9, "view")).selfReported, false);
    assert.equal(await run(1, "self", {}, legacy), null);
    assert.equal(await run(4, "self"), null);
    assert.equal(await run(1, "self", member(9)), null);
    assert.equal((await run(1, "view")).canSelfRecord, true);
    assert.equal((await run(1, "self")).ok, true);
    assert.equal((await run(1, "self")).ok, true);
    const selfRecorded = await run(1, "view");
    assert.equal(selfRecorded.confirmed, true);
    assert.equal(selfRecorded.selfReported, true);
    assert.equal(selfRecorded.roster.find(p => p.id === id(101)).selfReported, true);
    assert.equal(selfRecorded.canShare, false);
    assert.deepEqual(await dates(1, 1), [{ date: day, selfReported: true }]);
    assert.equal(await gathering(1, "board", { session }), null);
    assert.ok((await gathering(1, "history")).some(entry => entry.date === selfRecorded.date && entry.status === "present"));
    assert.equal((await run(9, "mark", member(1))).ok, true);
    assert.equal((await run(1, "view")).selfReported, false);
    assert.equal((await run(1, "view")).canShare, true);
    assert.ok((await gathering(1, "board", { session })).some(person => person.mine));

    await signedIn(1);
    const next = (await save(`${today}+1`)).id;
    assert.equal(await run(1, "self", {}, next), null);
    assert.equal((await run(1, "grant", member(4), next)).ok, true);
    await setup(`update public.prayer_meetings set event_date=${today}-7 where id='${future}';
      update public.prayer_meetings set event_date=${today} where id='${next}';
      update public.members set role='owner' where id='${id(107)}';`);
    assert.equal(await run(7, "self", {}, next), null);
    assert.equal((await run(4, "view", {}, next)).canSelfRecord, true);
    assert.equal((await run(4, "self", {}, next)).ok, true);
    assert.equal(await dates(4, 1), null);
    assert.deepEqual(await dates(1, 1), []);
    assert.equal((await run(4, "view", {}, next)).selfReported, true);
    assert.equal(await run(4, "remove", member(4), next), null);
    assert.equal((await run(1, "revoke", member(4), next)).ok, true);
    assert.equal(await run(4, "self", {}, next), null);
    await setup(`update app_private.gatherings set cancelled=true where prayer_id='${next}';`);
    assert.equal(await run(9, "self", {}, next), null);
    assert.deepEqual(await dates(4, 4), []);
    await setup("select 1");
    assert.equal(await query(`select count(*)::int v from public.audit_logs where action='checkin.add'
      and metadata->'self_reported'='true'::jsonb`), 2);

    const adminMigration = read("db/089_prayer_admin_attendance.sql").trimEnd();
    assert.ok(schema.includes(adminMigration));
    await signedIn(1);
    const recent = (await save(`${today}-2`)).id;
    const expired = (await save(`${today}-30`)).id;
    const tomorrow = (await save(`${today}+1`)).id;
    await setup(`update public.prayer_meetings set event_date=${today}-3 where id='${next}';`);
    await signedIn(1);
    const current = (await save(today)).id;
    assert.equal((await run(1, "self", {}, current)).ok, true);
    await setup(read("db/088_bible_avatar_presets.sql"));
    await setup(adminMigration);
    const avatars = read("db/090_prayer_topic_avatars.sql").trimEnd();
    assert.ok(schema.includes(avatars));
    await setup(avatars);
    const sharingAudit = read("db/098_shared_prayer_audit.sql").trimEnd();
    assert.ok(schema.includes(sharingAudit));
    await setup(sharingAudit);
    // Do not silently approve pending records when installing the new policy.
    const pending = await run(1, "view", {}, current);
    assert.equal(pending.canShare, false);
    assert.equal(pending.canConfirmSelf, true);
    assert.equal((await run(1, "self", {}, current)).ok, true);
    assert.equal((await run(1, "view", {}, current)).canShare, true);
    assert.equal((await run(9, "self", {}, current)).ok, true);
    assert.equal((await run(9, "view", {}, current)).canShare, true);
    assert.equal(await run(7, "self", {}, current), null);
    assert.equal(await run(1, "self", member(3), current), null);
    assert.equal(await run(1, "self", {}, tomorrow), null);
    assert.equal(await run(1, "mark", member(3), tomorrow), null);
    assert.equal((await run(1, "grant", member(4), current)).ok, true);
    assert.equal((await run(4, "self", {}, current)).ok, true);
    assert.equal((await run(4, "view", {}, current)).canShare, false);
    assert.equal((await run(4, "view", {}, current)).canConfirmSelf, false);
    assert.equal(await run(4, "remove", member(4), current), null);
    const currentSession = (await gathering(1, "sessions")).items.find(p => p.source === current).session;
    assert.equal(await gathering(4, "board", { session: currentSession }), null);
    assert.equal((await gathering(1, "share", { session: currentSession, consent: true, body: "Today" })).ok, true);
    assert.ok((await gathering(9, "board", { session: currentSession })).some(p => p.body === "Today"));
    // Upgrade a meeting with an existing share. The order must survive later edits.
    const ordering = read("db/099_prayer_board_order.sql").trimEnd();
    assert.ok(schema.includes(ordering));
    await setup(ordering);
    await setup(`update app_private.shared_prayers set consent_at=now()-interval '1 hour'
      where session_id='${currentSession}' and member='${id(101)}'`);
    // Match by roster identity, not the display name. Never expose the original profile JSON.
    await setup(`update public.members set name='Person 1',
      custom_fields='{"profile_avatar":{"kind":"preset","preset":"bible-noah","extra":"private"}}'
      where id='${id(101)}';
      update public.members set name='Person 1' where id='${id(103)}';`);
    assert.equal((await run(1, "mark", member(3), current)).ok, true);
    const topics = await gathering(3, "board", { session: currentSession });
    assert.ok(topics.every(p => !p.member && !p.account));
    assert.deepEqual(topics.filter(p => p.name === "Person 1").map(p => p.avatar), [
      { kind: "preset", preset: "bible-noah" }, { kind: "preset", preset: "default" },
    ]);
    const [shared] = await gathering(3, "prayers", { session: currentSession });
    assert.deepEqual(shared.avatar, { kind: "preset", preset: "bible-noah" });
    assert.equal(await gathering(4, "prayers", { session: currentSession }), null);
    const shareEdit = { session: currentSession, consent: true, revision: shared.revision, body: "Synthetic revised topic" };
    await setup("alter table public.audit_logs add constraint fixture_reject_topic_edit check (action <> 'prayer.share.update')");
    await assert.rejects(gathering(1, "share", shareEdit), /fixture_reject_topic_edit/);
    assert.equal((await gathering(1, "prayers", { session: currentSession }))[0].body, "Today");
    await setup("alter table public.audit_logs drop constraint fixture_reject_topic_edit");
    assert.deepEqual(await gathering(1, "share", shareEdit), { ok: true });
    assert.deepEqual(await gathering(1, "share", shareEdit), { error: "changed" });

    const delegateShare = { session: currentSession, ...member(3), consent: true, body: "Synthetic proxy topic" };
    assert.equal(await gathering(4, "share_for", delegateShare), null);
    assert.deepEqual(await gathering(9, "share_for", delegateShare), { ok: true });
    const beforeProxyEdit = (await gathering(9, "board", { session: currentSession })).find(person => person.member === id(103));
    assert.deepEqual(await gathering(9, "share_for", {
      ...delegateShare, revision: beforeProxyEdit.revision, body: "Synthetic proxy revision",
    }), { ok: true });
    const ownTopic = (await gathering(3, "board", { session: currentSession })).find(person => person.mine);
    const ordered = async n => (await gathering(n, "board", { session: currentSession })).map(p => p.body);
    const sequence = ["Synthetic revised topic", "Synthetic proxy revision", null];
    for (const viewer of [1, 3, 9]) assert.deepEqual(await ordered(viewer), sequence);
    await setup(`update app_private.shared_prayers set consent_at=now()+interval '1 hour'
      where session_id='${currentSession}' and member='${id(101)}'`);
    assert.deepEqual(await ordered(3), sequence);
    assert.ok((await gathering(3, "board", { session: currentSession })).every(p =>
      !("first_shared_at" in p) && !("consent_at" in p)));
    assert.deepEqual(await gathering(3, "withdraw", { session: currentSession, revision: beforeProxyEdit.revision }), { error: "changed" });
    assert.deepEqual(await gathering(3, "withdraw", { session: currentSession, revision: ownTopic.revision }), { ok: true });
    assert.deepEqual(await ordered(3), [sequence[0], null, null]);
    await setup(`update app_private.gatherings set prayer_sharing_closed=true where prayer_id='${current}';`);
    assert.equal((await run(1, "view", {}, current)).canShare, false);
    assert.equal(await gathering(1, "board", { session: currentSession }), null);
    assert.deepEqual(await gathering(1, "erase_closed"), { ok: true });
    assert.deepEqual(await gathering(1, "erase_closed"), { ok: true });

    await setup("select 1");
    const topicAudit = session => db.query(`
      select action, actor_member_id, metadata, before_data, after_data
      from public.audit_logs
      where target_id=$1 and action like 'prayer.%'
      order by action, actor_member_id`, [session]);
    const prayerLogs = (await topicAudit(currentSession)).rows;
    const seattleDate = await query(`select ${today}::text v`);
    assert.deepEqual(prayerLogs, [
      ["prayer.share.create", id(101), id(101)],
      ["prayer.share.update", id(101), id(101)],
      ["prayer.share.withdraw", id(101), id(101)],
      ["prayer.share.withdraw", id(103), id(103)],
      ["prayer.share_for.create", id(109), id(103)],
      ["prayer.share_for.update", id(109), id(103)],
    ].map(([action, actor_member_id, subject]) => ({
      action, actor_member_id,
      metadata: { member: subject, meetingDate: seattleDate, meetingKind: "prayer" },
      before_data: null, after_data: null,
    })));

    await setup(`update public.groups set leader_member_id='${id(104)}' where id='${id(30)}';
      insert into public.attendance_events(id, event_date, title)
        values('${id(40)}', ${today}, '순모임');`);
    const group = await gathering(4, "open", { source: id(40), scope: id(30) });
    assert.ok(group.code);
    assert.deepEqual(await gathering(3, "check", group), { ok: true });
    assert.deepEqual(await gathering(3, "share", { session: group.session, consent: true, body: "Synthetic group topic" }), { ok: true });
    const [groupTopic] = await gathering(3, "prayers", group);
    assert.deepEqual(await gathering(3, "withdraw", { session: group.session, revision: groupTopic.revision }), { ok: true });
    await assert.rejects(query("select public.search_audit_logs_by_person('all', '', 'prayer') v"), /unavailable/);
    await setup(`update public.groups set name='Renamed group' where id='${id(30)}';`);
    assert.deepEqual((await topicAudit(group.session)).rows, [
      "prayer.share.create", "prayer.share.withdraw",
    ].map(action => ({
      action, actor_member_id: id(103),
      metadata: { member: id(103), meetingDate: seattleDate, meetingKind: "group", groupName: "Fixture group" },
      before_data: null, after_data: null,
    })));
    await signedIn(1);
    const groupAuditPage = await query("select public.search_audit_logs_by_person('actor', 'Person 1', 'prayer') v");
    assert.equal(groupAuditPage.items.filter(log => log.target_id === group.session).length, 2);

    const past = await run(1, "view", {}, recent);
    assert.equal(past.past, true);
    assert.equal(past.canAssign, false);
    assert.equal(past.canRecord, true);
    assert.equal(past.canShare, false);
    assert.equal(await run(1, "grant", member(4), recent), null);
    assert.equal(await run(4, "self", {}, recent), null);
    assert.equal(await run(3, "mark", member(4), recent), null);
    assert.equal((await run(1, "self", {}, recent)).ok, true);
    assert.equal((await run(1, "mark", member(3), recent)).ok, true);
    const prior = (await gathering(1, "sessions")).items.find(p => p.source === recent);
    assert.equal(prior.confirmed, true);
    assert.equal(prior.state, "closed");
    assert.equal((await gathering(1, "share", {session: prior.session, consent: true, body: "Recent"})).ok, true);
    assert.ok((await gathering(3, "board", {session: prior.session})).some(p => p.body === "Recent"));
    assert.equal((await run(9, "remove", member(3), recent)).ok, true);
    assert.equal(await gathering(3, "board", {session: prior.session}), null);
    assert.equal((await run(1, "remove", member(1), recent)).ok, true);
    assert.equal(await gathering(1, "board", {session: prior.session}), null);
    assert.equal((await run(9, "self", {}, expired)).ok, true);
    assert.equal((await run(9, "view", {}, expired)).canShare, false);
    assert.equal((await run(9, "view", {}, expired)).confirmed, true);
    await setup("select 1");
    assert.equal(await query(`select count(*)::int v from public.audit_logs where action='checkin.add'
      and metadata->>'retroactive'='true' and metadata->>'self_check'='true'`), 2);
    assert.equal(await query(`select bool_and((closes_at at time zone 'America/Los_Angeles')::date=event_date+1) v
      from app_private.gatherings where prayer_id in ('${recent}', '${expired}')`), true);
    await setup(`update app_private.gatherings set cancelled=true where prayer_id='${recent}';`);
    assert.equal(await run(1, "self", {}, recent), null);
    await db.exec("set role anon");
    await assert.rejects(query("select public.my_prayer_attendance(null,null,'prayer_attendance_self','{}') v"), /permission denied/);
    await assert.rejects(query("select public.prayer_attendance_dates(null,null,null) v"), /permission denied/);
  } finally {
    await db.close();
  }
});

test("Sunday self check-in creates only today's worship and preserves existing attendance", async () => {
  const db = new PGlite();
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const setup = sql => db.exec("reset role; " + sql);
  const query = async (sql, values = []) => (await db.query(sql, values)).rows[0].v;
  const call = async (person, op, member = person) => {
    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${id(person)}';`);
    return query("select public.my_sunday_worship($1,$2,$3) v", [id(person), id(member + 100), op]);
  };
  const clock = day => setup(`create or replace function app_private.worship_seattle_date()
    returns date language sql stable set search_path='' as $$select date '${day}'$$;`);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);

    const saturday = "2099-12-12", sunday = "2099-12-13", monday = "2099-12-14";
    for (const day of [saturday, sunday, monday]) {
      assert.equal(await query("select extract(isodow from $1::date)::int v", [day]),
        day === saturday ? 6 : day === sunday ? 7 : 1);
    }
    await setup("update app_private.space_policy set enabled=true");
    for (const person of [1, 2, 3, 4]) {
      await setup(`insert into auth.users(id) values('${id(person)}');
        insert into public.members(id,auth_user_id,name,role,status,custom_fields)
        values('${id(person + 100)}','${id(person)}','Fixture','member','${person === 3 ? "new" : "active"}',
          '${person === 4 ? '{"test_account":true}' : '{}'}');`);
    }
    await clock(saturday);
    assert.deepEqual(await call(1,"worship_check"), {state:"closed"});
    await clock(sunday);
    assert.deepEqual(await call(1,"worship_status"), {state:"open"});
    await assert.rejects(call(1,"worship_check",2), /unavailable/);
    await assert.rejects(call(3,"worship_check"), /unavailable/);
    assert.deepEqual(await call(4,"worship_check"), {state:"unavailable"});
    await setup("set role anon");
    await assert.rejects(query("select public.my_sunday_worship(null,null,'worship_status') v"), /permission denied/);
    await setup("select 1");
    assert.equal(await query("select count(*)::int v from public.attendance_events"), 0);
    await setup(`alter table public.audit_logs add constraint fixture_reject_checkin check (action <> 'checkin.confirm')`);
    await assert.rejects(call(1,"worship_check"), /fixture_reject_checkin/);
    await setup("alter table public.audit_logs drop constraint fixture_reject_checkin");
    assert.equal(await query("select count(*)::int v from public.attendance_events"), 0);
    assert.deepEqual(await call(1,"worship_check"), {state:"confirmed"});
    assert.deepEqual(await call(1,"worship_check"), {state:"confirmed"});

    await setup(`insert into public.attendance_events(id,event_date,title) values('${id(60)}','${sunday}','주일 예배');
      insert into public.attendance_records(event_id,member_id,status,note) values('${id(60)}','${id(102)}','excused','Keep reason');`);
    assert.deepEqual(await call(2,"worship_status"), {state:"correction"});
    assert.deepEqual(await call(2,"worship_check"), {state:"correction"});
    await clock(monday);
    assert.deepEqual(await call(1,"worship_check"), {state:"closed"});
    await setup("select 1");
    assert.deepEqual(await query("select array_agg(status::text || ':' || coalesce(note,'') order by status::text) v from public.attendance_records"),
      ["excused:Keep reason","present:"]);
    assert.equal(await query("select count(*)::int v from public.audit_logs where action='checkin.confirm'"), 1);
    assert.equal(await query("select count(*)::int v from public.attendance_events where title='순모임'"), 0);
  } finally {
    await db.close();
  }
});
