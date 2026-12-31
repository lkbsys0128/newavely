import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
test("weekly rotations protect list privacy and atomically change the next reminder and inbox", { timeout: 90000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    const [before, body] = read("db/schema.sql").split("-- 156_member_rotations.sql");
    const migration = read("db/156_member_rotations.sql");
    assert.ok(body.trim().startsWith(migration.split("end $newavely_once$;")[1].trim()));
    await db.exec(before);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[]);");
    await db.exec(migration);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    const ids = Array.from({length:5}, () => crypto.randomUUID());
    const [admin,a,b,c,pending] = ids;
    for (const [i,id] of ids.entries()) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into auth.sessions values($1,$1,null)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"사용자"+i,i ? "member":"admin",i===4?"new":"active"]);
    }
    const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
    const call = async (sql,...args) => (await db.query("select (select "+sql+") as value",args)).rows[0].value;
    const view = () => call("member_rotations()");
    const roster = (kind,start,people,rev=0,consent=false) =>
      call("save_rotation($1,$2,$3,$4,$5)",kind,rev,start,people,consent);
    const swap = (x,y,rev=1,yes=true) => call("exchange_rotation('prayer',$1,$2,$3,$4)",rev,x,y,yes);
    const notice = (id,when) => call("jsonb_agg(n) from app_private.rotation_notices($1,$1,$2) n",id,when);
    const inbox = (read=[],muted=null) => call("member_inbox_v2($1,$2)",read,muted);
    const sunday = await call("t::text from (select (now() at time zone 'America/Los_Angeles')::date + (14-extract(isodow from now() at time zone 'America/Los_Angeles')::int) t) v");
    const offset = n => new Date(Date.parse(sunday)+86400000*n).toISOString().slice(0,10);
    for (const role of ["anon","authenticated","service_role"]) {
      await db.exec("reset role; set role "+role);
      await assert.rejects(db.exec("select * from app_private.rotation_seats"),/permission denied/);
      if(role!=="authenticated") await assert.rejects(view(),/permission denied/);
    }
    await login(admin);
    await assert.rejects(view(),/forbidden/);
    await db.exec("reset role; update app_private.space_policy set enabled=true");
    await login(pending);
    await assert.rejects(view(),/forbidden/);
    await login(b);
    await assert.rejects(roster("qt",sunday,[b,c]),/forbidden/);
    await login(admin);
    assert.deepEqual((await view()).setup,["prayer","qt"]);
    assert.equal((await call("rotation_candidates('qt','사용자')")).length,4);
    await assert.rejects(roster("prayer",sunday,[a,a]),/invalid list/);
    await assert.rejects(roster("prayer",sunday,[a,pending]),/invalid participant/);
    await assert.rejects(roster("prayer",offset(1),[a,b]),/invalid list/);
    await roster("prayer",sunday,[a,b]);
    await roster("qt",offset(3),[b,c]);
    assert.deepEqual((await view()).lists,[]);
    await assert.rejects(roster("prayer",sunday,[admin,b],1,true),/forbidden/);
    await assert.rejects(swap(sunday,offset(7)),/forbidden/);
    await login(c);
    assert.deepEqual((await view()).lists.map(l=>l.kind),["qt"]);
    await assert.rejects(swap(sunday,offset(7)),/forbidden/);
    await login(a);
    assert.deepEqual((await call("member_rotations(true)")).lists,[{kind:"prayer",next:sunday}]);
    await assert.rejects(swap(sunday,offset(7),1,false),/consent/);
    for (const [x,y] of [[sunday,offset(8)],[offset(7),sunday],[sunday,offset(14)],[sunday,offset(371)]])
      await assert.rejects(swap(x,y),/invalid turn/);
    await db.exec("reset role; set role service_role");
    for(const id of [a,b,c]) await call("web_push_device($1,$1,'enable',$1::uuid::text,'{}','ko',false,false)",id);
    await db.exec("reset role");
    const beforeNine = offset(-1)+" 08:59 America/Los_Angeles";
    const nine = offset(-1)+" 09:00 America/Los_Angeles";
    await db.exec("delete from app_private.rotation_updates");
    assert.equal(await notice(a,beforeNine),null);
    const qtDue = (await notice(b, offset(2)+" 09:00 America/Los_Angeles"))[0];
    assert.equal(qtDue.kind,"qtTurn");
    assert.equal(qtDue.event_date,offset(3));
    assert.equal(await notice(c,offset(2)+" 09:00 America/Los_Angeles"),null);
    assert.equal((await notice(a,nine))[0].kind,"prayerTurn");
    await login(a);
    await swap(sunday,offset(7));
    assert.equal((await view()).lists[0].next,offset(7));
    assert.equal((await view()).lists[0].turns[2].pos,1);
    await assert.rejects(swap(offset(7),sunday),/stale/);
    await db.exec("reset role");
    assert.ok(!(await notice(a,nine)).some(n=>n.kind==="prayerTurn"));
    assert.ok((await notice(b,nine)).some(n=>n.kind==="prayerTurn"));
    await db.exec("set role service_role");
    const jobs=await call("web_push_claim()");
    assert.deepEqual(jobs.map(j=>j.kind),["prayerTurnChanged","prayerTurnChanged"]);
    assert.deepEqual(await call("web_push_claim()"),[]);
    await login(b);
    const item=(await inbox()).items[0];
    assert.equal(item.date,sunday);
    assert.equal((await inbox([item.id])).items[0].read,true);
    assert.equal((await inbox([],["duty"])).items.length,0);
    await assert.rejects(roster("prayer",sunday,[b,c],2,true),/forbidden/);
    await login(a);
    await assert.rejects(roster("prayer",sunday,[a,c],2),/consent/);
    await roster("prayer",sunday,[a,c],2,true);
    await login(b);
    assert.deepEqual((await view()).lists.map(l=>l.kind),["qt"]);
    assert.equal((await inbox([],[])).items.length,0);
    await db.exec("reset role; update members set auth_user_id=null where id='"+a+"'");
    await login(a);
    await assert.rejects(view(),/forbidden/);
    await login(c);
    assert.equal((await view()).lists[0].editor,true);
  } finally { await db.close(); }
});
