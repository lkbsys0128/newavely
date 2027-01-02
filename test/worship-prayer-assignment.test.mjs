import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const admin = crypto.randomUUID();
const ops = crypto.randomUUID();

function actions(day, rpc, viewer = { role: "admin", access: [] }, service = rpc) {
  const invalidated = [];
  const load = appModuleLoader({ globals: { crypto, structuredClone }, mocks: {
    "next/cache": { revalidatePath: path => invalidated.push(path), updateTag: tag => invalidated.push(tag) },
    "@/lib/supabase/cached-public-read": { bulletinEditionTag: "edition" },
    "@/lib/supabase/current-member-row": { readCurrentMemberRow: async () => ({data:{role:viewer.role,status:"active"}}) },
    "@/lib/supabase/individual-access": { readIndividualAccess: async () => viewer.access },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: viewer && { id: admin }, supabase: { rpc } }) },
    "@/lib/supabase/service-role": { createServiceRoleClient: () => ({ rpc: service }) },
    "@/lib/prayer-meetings": { seattleDate: () => day },
  }});
  return { ...load("src/app/worship/prayer-actions.ts"), invalidated, load };
}

test("the prayer editor writes through the versioned bulletin RPC and the cue reads that same Sunday", {timeout:90000}, async () => {
  const db = new PGlite();
  const value = async (expr,args=[]) => (await db.query("select "+expr+" as result",args)).rows[0].result;
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    const day = await value("app_private.duty_sunday()::text");
    for (const id of [admin,ops]) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,'Example',$2,'active')",[id,id===admin?"admin":"member"]);
    }
    await db.query("insert into app_private.worship_team_assignments values($1,'service')",[ops]);
    await db.query("insert into public.bulletin_prayer_roster(start_date,names,version) values($1,array['Rotation','Next'],1)",[day]);
    const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
    await login(admin);
    const rpc = async (fn,params) => {
      assert.ok(["worship_week","read_worship_cue","save_web_bulletin"].includes(fn));
      const data = fn==="save_web_bulletin"
        ? await value("save_web_bulletin($1,$2,$3,$4,$5)",[params.p_title,params.p_date,params.p_content,params.p_version,params.p_publish])
        : await value(fn+"($1)",[params.p_day]);
      return {data};
    };
    const service = async (fn,params) => {
      assert.equal(fn,"read_bulletin_worship_sync");
      await db.exec("reset role; set role service_role");
      try { return {data:await value("read_bulletin_worship_sync($1)",[params.p_day])}; }
      finally { await login(admin); }
    };
    const { savePrepPrayer,readPrepPrayer,readPrepNext,invalidated,load } = actions(day,rpc,undefined,service);
    const { worshipCues } = load("src/lib/worship-cue.ts");
    const { setPrayerName,prayerName } = load("src/lib/bulletin-prayer-roster.ts");
    const cueName = async () => worshipCues(await value("read_worship_cue($1)",[day])).find(c=>c.title==="cuePrayer").owner;
    const basis = async () => (await value("worship_week($1)",[day])).basis.bulletin;
    const draft = async () => (await value("get_bulletin_history()"))[0];
    const input = { day, basis:await basis(),name:"  김예시  ",publish:false };
    assert.equal((await readPrepPrayer(day)).rotation,"Rotation");
    assert.equal((await savePrepPrayer({...input,publish:true})).error,"wwConflict");
    assert.ok((await savePrepPrayer(input)).saved);
    assert.equal((await draft()).published,false);
    assert.equal((await draft()).content,null);
    assert.equal(await cueName(),"김예시");
    assert.equal((await readPrepPrayer(day)).name,"김예시");
    assert.equal((await savePrepPrayer({...input,name:"Stale"})).error,"wwConflict");
    assert.deepEqual(invalidated,["/bulletin","/worship/cue"]);
    await login(ops);
    assert.equal(await cueName(),undefined);
    await login(admin);
    const edition = await draft();
    const content = edition.draft_content;
    setPrayerName(content,"next","Next");
    await value("save_web_bulletin($1,$2,$3,$4,true)",["Title",day,content,edition.version]);
    assert.ok((await savePrepPrayer({...input,basis:await basis(),name:"이예시 집사",publish:true})).saved);
    const published = await draft();
    assert.equal(prayerName(published.content,"current"),"이예시 집사");
    assert.equal(prayerName(published.content,"next"),"Next");
    assert.equal(published.title,"Title");
    assert.equal(await readPrepNext(day,await basis()),"Next");
    assert.equal(await readPrepNext(day,input.basis),null);
    assert.ok(invalidated.includes("edition"));
    assert.ok(invalidated.includes("/bulletin/public"));
    await login(ops);
    assert.equal(await cueName(),"이예시 집사");
    await login(admin);
    content.sections[1].rows.push({...content.sections[0].rows[0],body:"Unpublished notice"});
    await value("save_web_bulletin($1,$2,$3,$4,false)",["Private",day,content,published.version]);
    const change = {...input,basis:await basis(),name:"박예시"};
    assert.equal((await savePrepPrayer({...change,publish:true})).error,"wwConflict");
    assert.ok((await savePrepPrayer(change)).saved);
    assert.equal(await cueName(),"박예시");
    const edited=await draft();
    assert.equal(edited.draft_title,"Private");
    assert.equal(edited.draft_content.sections[1].rows[0].body,"Unpublished notice");
    assert.deepEqual(edited.content,published.content);
    assert.equal(edited.title,published.title);
    assert.ok((await savePrepPrayer({...input,basis:await basis(),name:""})).saved);
    assert.equal(await cueName(),"Rotation");
    assert.ok((await savePrepPrayer({...input,basis:await basis(),name:"김예시",next:"김다음"})).saved);
    assert.equal(await readPrepNext(day,await basis()),"김다음");
    assert.equal(await cueName(),"김예시");
    assert.equal((await draft()).draft_content.sections[0].rows.filter(row=>row.title==="기도").length,1);
    await login(ops);
    assert.equal(await cueName(),"이예시 집사");

    // The new roster is live even with conflicting draft and published names.
    // Use real exchange RPCs so pending and approved swaps exercise the same lookup.
    const unlinked = crypto.randomUUID();
    const outsider = crypto.randomUUID();
    await db.exec("reset role; update app_private.space_policy set enabled=true");
    await db.query("insert into members(id,name,role,status) values($1,'명단참여','member','active')",[unlinked]);
    await db.query("insert into auth.users(id) values($1)",[outsider]);
    await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,'외부','member','active')",[outsider]);
    await db.query("update members set name=case when id=$1 then '첫담당' else '교환담당' end where id in ($1,$2)",[ops,admin]);
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await value("has_function_privilege($1,'app_private.worship_prayer_rotation(date)','execute')",[role]),false);
      assert.equal(await value("has_function_privilege($1,'public.read_worship_cue(date)','execute')",[role]),role==="authenticated");
    }
    await login(admin);
    const before = await draft();
    const boardName = async () => (await value("worship_week($1)",[day])).rosterPrayer;
    await value("save_rotation('prayer',0,$1,$2,true)",[day,[ops,admin,unlinked]]);
    assert.equal(await boardName(),"첫담당");
    assert.equal(await cueName(),"첫담당");
    assert.equal((await value("read_worship_cue($1::date-7)",[day])).rosterPrayer,undefined);
    await assert.rejects(value("read_worship_cue($1::date+7)",[day]),/week_locked/);
    await login(outsider);
    await assert.rejects(value("read_worship_cue($1)",[day]),/forbidden/);
    await login(ops);
    assert.equal(await cueName(),"첫담당");
    assert.equal(await boardName(),undefined);
    const cue = await value("read_worship_cue($1)",[day]);
    assert.doesNotMatch(JSON.stringify(cue),/교환담당|명단참여|김예시/);
    await value("request_rotation_exchange('prayer',1,$1,$1::date+7,true)",[day]);
    await login(admin);
    assert.equal(await cueName(),"첫담당");
    await value("review_rotation_exchange('prayer',1,(member_rotations()#>>'{lists,0,requests,0,id}')::uuid,'approve')");
    assert.equal(await cueName(),"교환담당");
    assert.equal(await boardName(),"교환담당");
    await db.exec("reset role; insert into app_private.worship_early_openings(sunday) values(app_private.duty_sunday()+7)");
    await login(admin);
    assert.equal((await value("read_worship_cue($1::date+7)",[day])).rosterPrayer,"첫담당");
    await value("save_rotation('prayer',2,$1,$2,true)",[day,[unlinked,admin]]);
    assert.equal(await cueName(),"명단참여");
    await db.exec("reset role");
    await db.query("update members set status='new' where id=$1",[unlinked]);
    await login(admin);
    assert.equal(await boardName(),"");
    assert.equal(await cueName(),undefined);
    assert.deepEqual(await draft(),before);
  } finally { await db.close(); }
});

test("prayer changes reject untrusted fields, restricted viewers, closed dates and publication without permission", async () => {
  const day="2027-01-03";
  const input={day,basis:"a".repeat(32),name:"Example",publish:false};
  let calls=0;
  const rpc=async()=>{calls++; return {data:null};};
  for (const viewer of [null,{role:"member",access:["publish"]},{role:"leader",access:["ministryLead"]}]) {
    const action=actions(day,rpc,viewer);
    assert.ok((await action.savePrepPrayer(input)).error);
  }
  const action=actions(day,rpc,{role:"member",access:["bulletin"]});
  for(const extra of [{publish:true},{day:"2026-12-27"},{day:"2027-01-17"},{day:"2027-01-04"},{name:"A,B"},{name:"x".repeat(121)},{content:{}}])
    assert.ok((await action.savePrepPrayer({...input,...extra})).error);
  assert.equal(calls,0);
  assert.equal((await action.savePrepPrayer({...input,day:"2027-01-10"})).error,"wwLocked");
  assert.equal(calls,1);
});

test("image-only, hidden, duplicate or full orders require review without saving", async () => {
  const day = "2027-01-03";
  const input = { day, basis: "a".repeat(32), name: "Example", publish: false };
  let draft;
  const calls = [];
  const rpc = async fn => {
    calls.push(fn);
    return { data: { day, canBulletin: true, basis: { bulletin: input.basis } } };
  };
  const action = actions(day, rpc, { role: "member", access: ["bulletin"] }, async () => ({ data: { draft } }));
  const { emptyBulletinContent, newBulletinRow } = action.load("src/lib/bulletin-content.ts");
  draft = { imageOnly: true };
  assert.equal((await action.savePrepPrayer(input)).error, "worshipSyncImage");
  draft = { content: emptyBulletinContent(), version: 1, title: "Title" };
  const order = draft.content.sections[0];
  order.visible = false;
  assert.equal((await action.savePrepPrayer(input)).error, "prepPrayerReview");
  order.visible = true;
  order.rows = ["기도", "대표기도"].map(title => newBulletinRow(title));
  assert.equal((await action.savePrepPrayer(input)).error, "prepPrayerReview");
  order.rows = Array.from({ length: 50 }, () => newBulletinRow("찬양"));
  assert.equal((await action.savePrepPrayer(input)).error, "prepPrayerReview");
  assert.deepEqual(calls, Array(4).fill("worship_week"));
});

test("ordinary bulletin saves preserve both prayer listings, including translations and version", async () => {
  const day = "2027-01-03";
  let writes = 0;
  let draft;
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { role: "admin", status: "active" } }) };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: admin } } }) }, from: () => q,
    rpc: async fn => { assert.equal(fn, "save_web_bulletin"); writes++; return { data: {} }; },
  };
  const load = appModuleLoader({ globals: { crypto, structuredClone }, mocks: {
    "next/cache": { revalidatePath() {}, updateTag() {} },
    "@/lib/supabase/server": { createClient: async () => client },
    "@/lib/prayer-meetings": { seattleDate: () => day },
    "./prayer-roster": { bulletinPrayerRoster: async () => ({ data: { version: 1, start: day, names: ["A","B"] } }) },
    "@/lib/supabase/service-role": { createServiceRoleClient: () => ({ rpc: async (fn, args) => {
      assert.equal(fn, "read_bulletin_worship_sync");
      assert.equal(args.p_day, day);
      return { data: { draft } };
    } }) },
  }});
  const { saveWebBulletin } = load("src/app/bulletin/actions.ts");
  const { emptyBulletinContent } = load("src/lib/bulletin-content.ts");
  const { setPrayerName, prayerRow } = load("src/lib/bulletin-prayer-roster.ts");
  const content = emptyBulletinContent();
  setPrayerName(content, "current", "A");
  setPrayerName(content, "next", "B");
  const input = { date: day, version: 1, title: "Title", content, publish: false };
  draft = { version: 1, content: structuredClone(content) };
  content.sections[0].rows.reverse();
  assert.equal((await saveWebBulletin(input)).ok, true);
  for (const slot of ["current", "next"]) {
    const changed = structuredClone(content);
    setPrayerName(changed, slot, "Other");
    assert.equal((await saveWebBulletin({ ...input, content: changed })).ok, false);
  }
  const translated = structuredClone(content);
  prayerRow(translated, "current").en = { person: { source: "A", value: "Other" } };
  assert.equal((await saveWebBulletin({ ...input, content: translated, publish: true })).ok, false);
  assert.equal((await saveWebBulletin({ ...input, version: 0 })).ok, false);
  draft = null;
  assert.equal((await saveWebBulletin({ ...input, version: 0 })).ok, true);
  assert.equal((await saveWebBulletin({ ...input, version: 0, content: translated })).ok, false);
  assert.equal(writes, 2);
});
