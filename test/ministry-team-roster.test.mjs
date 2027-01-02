import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("team roster is scoped to existing team access, filters non-person records and returns names only", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const body = read("db/177_ministry_team_roster.sql").split("end $newavely_once$;")[1].trim();
  assert.ok(read("db/schema.sql").includes(body));
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema app_private;
      create table public.members(id uuid primary key, auth_user_id uuid, name text, role text, status text, email text, custom_fields jsonb);
      create table public.deleted_auth_users(auth_user_id uuid);
      create table app_private.worship_team_assignments(member_id uuid, team text);
      create table app_private.worship_shared_roster(member_id uuid);
      create function app_private.worship_assignment_actor() returns public.members language sql stable as
        $$select m from public.members m where m.auth_user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
        and m.status in ('active','care') and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)$$;
      create function public.my_individual_permissions() returns text[] language sql stable as $$select '{}'::text[]$$;
    `);
    await db.exec(body);
    const ids = Array.from({length:11}, () => crypto.randomUUID());
    const rows = [
      ["Admin","admin","active",{},null], ["Own team","member","active",{},null],
      ["Legacy colleague","member","care",{ministries:["예배 진행팀"]},null],
      ["Other team","member","active",{ministries:["순팀"]},null],
      ["Outsider","member","active",{},null],
      ["Unconfirmed label","member","active",{ministries:["예배운영팀"]},null],
      ["Test","member","active",{test_account:true},null],
      ["System account","member","active",{ministry_account:true},null],
      ["Inactive","member","inactive",{},null], ["Deleted","member","active",{},null],
      ["Merged","member","active",{},"placeholder@merged.local"],
    ];
    for (const [index, row] of rows.entries()) {
      await db.query("insert into public.members values ($1,$1,$2,$3,$4,$6,$5)",[ids[index],...row]);
    }
    for (const n of [1,6,7,8,9,10]) await db.query("insert into app_private.worship_team_assignments values($1,'service')",[ids[n]]);
    for (const n of [2,3]) await db.query("insert into app_private.worship_shared_roster values($1)",[ids[n]]);
    await db.query("insert into public.deleted_auth_users values($1)",[ids[9]]);
    const login = async (index, role="authenticated") => db.exec("reset role; set role "+role+"; set request.jwt.claim.sub='"+(index === null ? "" : ids[index])+"'");
    const roster = async team => (await db.query("select public.read_ministry_team_roster($1) as roster",[team])).rows[0].roster;
    await login(1);
    assert.deepEqual(await roster("service"),["Legacy colleague","Own team"]);
    for (const team of ["music","welcome","groups","admin","invalid",null]) await assert.rejects(roster(team), /forbidden/);
    for(const index of [2,4,5,8,9]) {
      await login(index);
      await assert.rejects(roster("service"),/forbidden/);
    }
    await login(0);
    assert.deepEqual(await roster("groups"),["Other team"]);
    assert.deepEqual(await roster("welcome"),[]);
    await assert.rejects(roster("invalid"),/forbidden/);
    await login(null,"anon");
    await assert.rejects(roster("service"),/permission denied/);
    await db.exec("reset role");
    const privileges = (await db.query("select has_function_privilege('authenticated','public.read_ministry_team_roster(text)','execute') as auth, has_function_privilege('service_role','public.read_ministry_team_roster(text)','execute') as service")).rows[0];
    assert.deepEqual(privileges,{auth:true,service:false});
  } finally { await db.close(); }
});

test("all team layouts reuse the same read-only roster and preview names are synthetic", () => {
  assert.match(read("src/app/ministry/[team]/page.tsx"), /<MinistryTeamRoster names=\{await readMinistryTeamRoster\(team\)\}/);
  assert.match(read("src/app/ministry/[team]/music-team-space.tsx"), /await readMinistryTeamRoster\("music"\)/);
  assert.match(read("src/app/worship/worship-workspace.tsx"), /team && !task \? readMinistryTeamRoster\(team\)/);
  assert.match(read("src/app/worship/worship-board.tsx"), /<MinistryTeamRoster names=\{teamRoster\}/);
  assert.match(read("src/lib/supabase/ministry-team-roster.ts"), /visibleWorshipTeams[\s\S]*supabase.rpc\("read_ministry_team_roster"/);
});
