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
    assert.ok(schema.includes(read("db/108_ministry_inbox.sql").trimEnd()));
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
    await verifyMinistry(db,login,[admin,member,other,pending]);
  } finally { await db.close(); }
});

async function verifyMinistry(db, login, [owner, helper, lead, pending]) {
  const box = async (ids=[],muted=null) => (await db.query(
    "select member_inbox_v2($1::text[], $2::text[]) as box",[ids,muted])).rows[0].box;
  const kinds = async () => (await box()).items.map(i=>i.kind);
  const fixture = sql => db.exec("reset role; "+sql);
  const a = crypto.randomUUID(), b = crypto.randomUUID();
  const sunday = "(select d+7-extract(isodow from d)::int from (select (now() at time zone 'America/Los_Angeles')::date d) x)";
  await db.exec("reset role; set role anon");
  await assert.rejects(box(),/permission denied/);
  await login(pending);
  await assert.rejects(box(),/forbidden/);
  await fixture(`
    update members set role='owner' where id='${owner}';
    update members set role='staff', name='순장' where id='${lead}';
    insert into groups(id,name,leader_member_id) values ('${a}','A','${lead}'), ('${b}','B',null);
    update members set group_id='${a}',role='assistant' where id='${helper}';
    insert into members(name,group_id) values('순원','${a}'),('타순','${b}');
    insert into new_family_applicants(source_key,source_row_number,name) values('1',1,'PRIVATE');
  `);
  await login(helper);
  await assert.rejects(db.exec("select * from app_private.inbox_arrivals"),/permission denied/);
  const first = await box();
  assert.equal(first.items.filter(i=>i.kind==='groupArrival').length,1);
  assert.ok(!first.items.some(i=>i.kind==='familyArrival'));
  assert.doesNotMatch(JSON.stringify(first),/PRIVATE|순원|타순/);
  assert.ok((await box(first.items.map(i=>i.id))).items.every(i=>i.read));
  assert.ok(!(await box([],['group'])).items.some(i=>i.kind==='groupArrival'));
  assert.ok((await box()).muted.includes('group'));
  await login(lead);
  assert.equal((await kinds()).filter(k=>k==='groupArrival').length,2);
  await fixture(`update members set group_id='${b}' where name='순원';
    update members set role='welcome' where id='${helper}';
    update groups set leader_member_id=null where id='${a}';`);
  await login(lead);
  assert.ok(!(await kinds()).includes('groupArrival'));
  await login(helper);
  assert.ok((await kinds()).includes('familyArrival'));
  await fixture(`update members set role='member',name='사회담당' where id='${helper}';
    update individual_permissions set status='revoked' where member_id='${helper}';
    insert into individual_permissions(member_id,account_id,status,capability)
      values ('${helper}','${helper}','granted','newFamily');
    insert into sermon_materials(state,data) values('ready',jsonb_build_object('date',${sunday},'title','PRIVATE'));
    insert into app_private.worship_materials(sunday,revision,snapshot) values(${sunday},1,'{"digest":"ok"}');
    insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis)
      values(${sunday},'ads','done','','','ok'),(${sunday},'script','todo','사회담당 형제','','');
  `);
  await login(owner);
  await db.query("select public.set_worship_team_assignments($1,$2::text[],'{}'::text[])", [helper,["music","service"]]);
  await login(helper);
  assert.ok((await kinds()).includes('familyArrival'));
  assert.ok(!(await box()).available.includes('worship'));
  await fixture(`update individual_permissions set expires_on=current_date-2 where capability='newFamily';
    insert into individual_permissions(member_id,account_id,status,capability) values
      ('${helper}','${helper}','granted','ministryLead');`);
  await login(helper);
  const view = await kinds();
  assert.ok(!view.includes('familyArrival'));
  for (const k of ['sermonReady','adsReady','musicNeeded']) assert.ok(view.includes(k),k);
  assert.ok(!view.includes('scriptReady'));
  await fixture(`insert into individual_permissions(member_id,account_id,status,capability)
      values ('${helper}','${helper}','granted','sheetSync');`);
  await login(helper);
  const editor = await box();
  assert.ok(editor.items.some(i=>i.kind==='scriptReady'));
  assert.ok(!editor.items.some(i=>i.kind==='adsReady'));
  assert.doesNotMatch(JSON.stringify(editor),/PRIVATE|사회담당/);
  await fixture(`update app_private.worship_materials set snapshot='{"docsError":true,"sheetError":true,"digest":"ok"}';
    insert into prayer_generation_requests(id,requester_auth_user_id,event_date,input,token_hash,status)
      values ('${owner}','${owner}',current_date,'{}',repeat('a',64),'failed');
    insert into prayer_api_usage(response_id,request_id,stage,model,estimated_usd,pricing_version,search_calls)
      values ('resp_test','${owner}','research','mock',5,'2026-11-14-standard',0);
    insert into bulletin_generation_runs(id,requester,fingerprint,state) values('${owner}','${owner}','test','failed');`);
  await login(helper);
  for (const k of ['musicNeeded','adsReady','scriptReady','sourceError','prayerUsage','prayerFailed','bulletinFailed'])
    assert.ok(!(await kinds()).includes(k),k);
  await login(owner);
  const alerts = await box();
  for (const k of ['sourceError','prayerUsage','prayerFailed','bulletinFailed'])
    assert.ok(alerts.items.some(i=>i.kind===k),k);
  const muted = ['bulletin','prayer','duty','admin','access','system','worship','family','group'];
  assert.deepEqual((await box([],muted)).items,[]);
  await assert.rejects(box([],['unknown']),/invalid topics/);
  await box([],[]);
  await fixture(`update members set role='admin' where id='${owner}';
    update individual_permissions set status='revoked' where member_id='${helper}';`);
  await login(owner);
  assert.ok(!(await box()).available.includes('system'));
  assert.ok(!(await kinds()).includes('prayerUsage'));
  await login(helper);
  assert.ok(!(await kinds()).includes('sermonReady'));
}
