import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
test("inbox: membership, publication lifecycle, personal reads, preferences and explicit updates", { timeout: 90000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema = read("db/schema.sql");
    assert.ok(schema.includes(read("db/106_in_app_notifications.sql").trimEnd()));
    await db.exec(schema);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    const [admin, member, other, pending] = Array.from({length:4}, () => crypto.randomUUID());
    for (const [i, id] of [admin,member,other,pending].entries()) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,["운영자","김테스트","이테스트","등록전"][i],i ? "member" : "admin",i===3 ? "new" : "active"]);
    }
    const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
    const inbox = async (ids=[], muted=null) => (await db.query("select member_inbox($1::text[], $2::text[]) as box",[ids,muted])).rows[0].box;
    const important = async (v=3) => (await db.query("select announce_important_change('bulletin','2099-01-11',$1) as sent",[v])).rows[0].sent;
    await db.exec("set role anon");
    await assert.rejects(inbox(),/permission denied/);
    await login(pending);
    await assert.rejects(inbox(),/forbidden/);
    await login(member);
    await assert.rejects(db.exec("select * from app_private.inbox_events"),/permission denied/);
    await assert.rejects(important(),/forbidden/);
    await db.exec(`reset role;
      insert into bulletin(title,event_date,image_path,published) values('a','2099-01-11','',false);
      insert into prayer_meetings(event_date,entries) values('2000-01-01','[{"title":"기도","detail":"김테스트"}]');`);
    await login(member);
    assert.deepEqual((await inbox()).items,[]);
    await db.exec(`reset role; update bulletin set published=true,version=2,content='{"sections":[{"visible":true,"title":"예배 순서","rows":[{"title":"기도","person":"김테스트 형제"}]}]}'`);
    await login(member);
    const first = (await inbox()).items;
    assert.deepEqual(first.map(i=>i.kind).sort(),["bulletin","worshipDuty"]);
    const ids = first.map(i=>i.id);
    assert.ok((await inbox(ids)).items.every(i=>i.read));
    await login(other);
    assert.deepEqual((await inbox()).items.map(i=>[i.kind,i.read]),[["bulletin",false]]);
    await db.exec("reset role; update bulletin set title='b',version=3");
    await login(member);
    assert.ok((await inbox()).items.every(i=>i.read));
    await login(admin);
    assert.equal(await important(2),false);
    assert.equal(await important(),true);
    assert.equal(await important(),false);
    await login(member);
    const newer = (await inbox(ids)).items;
    assert.equal(newer.length,2);
    assert.ok(newer.some(i=>i.important && !i.read));
    assert.equal((await inbox([],["bulletin"])).items.length,1);
    assert.deepEqual((await inbox()).muted,["bulletin"]);
    await assert.rejects(inbox([],["secret"]),/invalid topics/);
    await db.exec(`reset role; insert into prayer_meetings(event_date,entries) values('2099-01-12','[{"title":"기도","detail":"시작기도 - 이테스트"}]');
      insert into individual_permissions(member_id,account_id,status,capability) values('${member}','${member}','pending','bulletin');
      insert into admin_feedback_messages(reporter_member_id,title,message) values('${member}','Private','Sensitive');
      insert into member_link_requests(requester_member_id) values('${pending}');`);
    await login(other);
    const theirs = (await inbox()).items;
    assert.deepEqual(theirs.map(i=>i.kind).sort(),["bulletin","prayer","prayerDuty"]);
    assert.ok(theirs.find(i=>i.kind==="prayer").prayerId);
    await login(admin);
    const queue = await inbox();
    assert.ok(queue.manager);
    for (const kind of ["request","link","feedback"]) assert.ok(queue.items.some(i=>i.kind===kind));
    assert.doesNotMatch(JSON.stringify(queue),/Private|Sensitive|김테스트/);
    await db.exec(`reset role; update members set role='member' where id='${admin}';
      update individual_permissions set status='granted';
      update prayer_meetings set entries='[{"title":"기도","detail":"기도 - 김테스트"}]', version=2 where event_date='2099-01-12';
      update bulletin set content='{"sections":[]}',version=4;`);
    await login(admin);
    assert.deepEqual((await inbox()).items.map(i=>i.kind).sort(),["bulletin","prayer"]);
    await login(other);
    assert.deepEqual((await inbox()).items.map(i=>i.kind).sort(),["bulletin","prayer"]);
    await login(member);
    assert.deepEqual((await inbox()).items.map(i=>i.kind).sort(),["granted","prayer","prayerDuty"]);
    await db.exec(`reset role; update members set name='김테스트' where id='${other}';
      update prayer_meetings set entries='[{"title":"기도","detail":"대표기도 - 김테스트"}]' where event_date='2099-01-12';
      update bulletin set content='{"sections":[{"visible":false,"title":"예배 순서","rows":[{"title":"기도","person":"운영자"}]}]}';`);
    for (const id of [member,other,admin]) {
      await login(id);
      assert.ok(!(await inbox()).items.some(item=>item.kind.endsWith("Duty")));
    }
    await db.exec(`reset role; update app_private.inbox_events set occurred_at=now()-interval '31 days';`);
    await login(other);
    assert.equal((await inbox()).items.length,0);
  } finally { await db.close(); }
});
