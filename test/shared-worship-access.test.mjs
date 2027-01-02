import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("common worship access is current-week, read-only and independent of private workspace access", {timeout:120000}, async () => {
  const db = new PGlite();
  const schema=read("db/schema.sql");
  const migration=read("db/166_shared_worship_readers.sql");
  const marker="\n-- 166_shared_worship_readers.sql";
  const [admin, music, service, welcome, groups, office, outsider, pending, newlyAssigned, deleted, testAccount] = Array.from({length:11},()=>crypto.randomUUID());
  const get = async (expr,args=[]) => (await db.query("select "+expr+" as value",args)).rows[0].value;
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    assert.equal(schema.split(marker)[1].split(/^-- \d{3}_/m)[0].trim(),migration.split("end $newavely_once$;")[1].trim());
    await db.exec(schema.split(marker)[0]);
    const accounts=[admin,music,service,welcome,groups,office,outsider,pending,newlyAssigned,deleted,testAccount];
    const teams=[null,"찬양팀","예배 진행팀","웰컴팀","순팀","행정팀",null,"웰컴팀",null,"순팀","웰컴팀"];
    for (const [i,id] of accounts.entries()) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      const fields=teams[i] ? { ministries:[teams[i]],...(id===testAccount && {test_account:true}) } : {};
      await db.query("insert into public.members(id,auth_user_id,name,role,status,custom_fields) values($1,$1,$2,$3,$4,$5)",
        [id,"Synthetic "+i,i===0?"admin":"member",id===pending?"new":"active",fields]);
    }
    await db.query("insert into app_private.worship_team_assignments values($1,'music')",[music]);
    await db.query("insert into public.deleted_auth_users(auth_user_id) values($1)",[deleted]);
    await db.exec(migration);
    assert.equal(await get("(select count(*)::int from app_private.worship_shared_roster)"),5);
    assert.equal(await get(`(select count(*)::int from public.audit_logs where action='worship.shared_roster.backfill' and after_data='{"count":5}'::jsonb)`),1);
    const [prior,day,next]=await get("array(select (app_private.duty_sunday()+i*7)::text from generate_series(-1,1)i)");
    const rotationMigration = read("db/172_worship_prayer_rotation.sql");
    assert.ok(schema.includes(rotationMigration.split("end $newavely_once$;")[1].trim()));
    await db.exec(rotationMigration);
    const progressMigration = read("db/173_sermon_progress.sql");
    assert.ok(schema.includes(progressMigration.split("end $newavely_once$;")[1].trim()));
    await db.exec(progressMigration);
    await db.exec("update app_private.space_policy set enabled=true");
    await db.query("insert into app_private.rotations values('prayer',$1,1,2)",[day]);
    await db.query("insert into app_private.rotation_seats values('prayer',1,$1,$1),('prayer',2,$2,$2)",[admin,music]);
    const dash=()=>get("public.read_shared_worship_dashboard()");
    const cue=d=>get("public.read_worship_cue($1)",[d]);
    // A real weekly task has private notes and metadata. The projection exposes only enums.
    await db.query("insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis) values($1,'music','done','secret-assignee','secret-note','native-music:1')",[day]);
    await db.query("insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo) values($1,1,true,$2,'secret-memo')",[day,JSON.stringify([{title:"Confirmed Song",key:"G",flow:"secret-flow"}])]);
    await login(music);
    const initial=await dash();
    assert.equal(initial.progress.sermon, "todo");
    // The shared response changes only the sermon status, never its content or the slide review.
    await db.exec("reset role");
    await db.query("insert into public.sermon_materials(state,data) values ('ready',$1),('draft',$2)", [
      JSON.stringify({ date:next, title:"secret-next" }), JSON.stringify({ date:day, title:"secret-title", manuscript:"secret-body" }),
    ]);
    await login(groups);
    assert.deepEqual(await dash(), initial);
    await db.exec("reset role");
    await db.query("update public.sermon_materials set state='ready' where data->>'date'=$1", [day]);
    await login(groups);
    const expected={ ...initial, progress:{ ...initial.progress, sermon:"done" } };
    assert.deepEqual(await dash(), expected);
    await db.exec("reset role");
    await db.query("insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis) values($1,'sermon','done','secret-assignee','secret-note','old')", [day]);
    await login(music);
    assert.deepEqual(await dash(), expected);
    assert.deepEqual((await get("public.worship_week($1)",[day])).editableSteps,["music"]);
    assert.equal(expected.progress.music,"done");
    assert.equal(Object.keys(expected.progress).length,7);
    assert.deepEqual(Object.keys(expected).sort(),["day","progress"]);
    assert.doesNotMatch(JSON.stringify(expected),/secret|native-music/);
    // Each of the other four initial roster teams gets the same status projection,
    // but no unrelated full, per-team, history or mutation privilege.
    for (const id of [service,welcome,groups,office]) {
      await login(id);
      assert.deepEqual(await dash(),expected);
      const access=await get("public.my_worship_access()");
      assert.equal(access.shared,true);
      assert.deepEqual(access.teams,[]);
      const sheet=await cue(day);
      assert.equal(sheet.shared,true);
      assert.equal(sheet.rosterPrayer,"Synthetic 0");
      assert.doesNotMatch(JSON.stringify(sheet),/Synthetic 1/);
      assert.equal(sheet.publishedOnly,true);
      assert.equal(sheet.cueSettings.editable,false);
      assert.deepEqual(sheet.songs,["Confirmed Song"]);
      assert.doesNotMatch(JSON.stringify(sheet),/secret/);
      await assert.rejects(cue(prior),/week_locked/);
      await assert.rejects(cue(next),/week_locked/);
      await assert.rejects(get("public.worship_week($1)",[day]),/forbidden/);
      await assert.rejects(get("public.worship_team_week($1,'shared')",[day]),/forbidden/);
      await assert.rejects(get("public.read_worship_music_plan($1)",[day]),/forbidden/);
      await assert.rejects(get("public.save_worship_cue_edits($1,0,'{}')",[day]),/forbidden/);
      await assert.rejects(db.query("update public.members set custom_fields='{}' where id=$1",[id]),/forbidden|policy/);
    }
    for (const id of [outsider,pending,deleted,testAccount]) {
      await login(id);
      await assert.rejects(dash(),/forbidden/);
      await assert.rejects(cue(day),/forbidden/);
    }
    await login(admin);
    await get("public.set_worship_team_assignments($1,array['welcome'],'{}'::text[])",[newlyAssigned]);
    await login(newlyAssigned);
    assert.deepEqual(await dash(),expected);
    assert.equal((await cue(day)).shared,true);
    await login(admin);
    await get("public.set_worship_team_assignments($1,'{}'::text[],array['welcome'])",[newlyAssigned]);
    await login(newlyAssigned);
    await assert.rejects(dash(),/forbidden/);
    await assert.rejects(cue(day),/forbidden/);
    await db.exec("reset role");
    for(const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'public.read_shared_worship_dashboard()','execute')",[role]),role==="authenticated");
      assert.equal(await get("has_table_privilege($1,'app_private.worship_shared_roster','select,insert,update,delete')",[role]),false);
    }
  } finally {await db.close();}
});

test("shared cue includes confirmed closing without disclosing announcement body",()=>{
  const { worshipCues }=appModuleLoader()("src/lib/worship-cue.ts");
  const source={day:"2027-01-10",current:"2027-01-10",early:false,shared:true,canAds:false,hasClosing:true};
  assert.equal(worshipCues(source).at(-1).title,"cueClosing");
});
