import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("individual team saves avoid form reset and retain the selection on conflict", async () => {
  let draft = null, request, result = "saved";
  const load = appModuleLoader({
    globals: { FormData: class { constructor(form) { this.fields = form; } } },
    mocks: {
      react: {
        useState: () => [draft, next => { draft = next; }],
        useActionState: action => [null, data => { request = action(null, data); }, false],
        startTransition: fn => fn(),
      },
      "./language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
      "./use-unsaved-draft-guard": { useUnsavedDraftGuard() {} },
      "@/app/worship/team-assignment-actions": {
        saveWorshipTeamAssignments: async (_, data) => {
          assert.equal(data.fields, form);
          return result;
        },
      },
    },
  });
  const { WorshipTeamAssignmentForm } = load("src/components/worship-team-assignment-form.tsx");
  const render = assigned => WorshipTeamAssignmentForm({ memberId: "a", assigned, labels: [] })
    .props.children.find(child => child?.type === "form");
  const input = el => el.props.children.find(child => child?.type === "fieldset")
    .props.children.flat().find(child => child.type === "label" && child.key === "admin").props.children[0];
  let form;
  for (const [assigned, checked, outcome, refreshed] of [
    [[], true, "saved", ["admin"]],
    [["admin"], false, "saved", []],
    [[], true, "conflict", []],
  ]) {
    result = outcome;
    input(render(assigned)).props.onChange({ target: { checked } });
    form = render(assigned);
    assert.equal(form.props.action, undefined, "a React form action resets checkboxes to initial defaults");
    let prevented = false;
    form.props.onSubmit({ currentTarget: form, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    assert.equal(await request, outcome);
    assert.equal(draft === null, outcome === "saved");
    assert.equal(input(render(refreshed)).props.checked, checked);
  }
});

test("team batch checks each selection, preserves unrelated teams and rolls back conflicts", {timeout:90000}, async () => {
  const db = new PGlite();
  const [admin,owner,lead,staff,a,b,inactive,merged,deleted] = Array.from({length:9},()=>crypto.randomUUID());
  const scalar = async (expr, args = []) => (await db.query("select " + expr + " as value", args)).rows[0].value;
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + id + "'");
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
    const name = "167_member_team_batch.sql";
    const [previous, fresh] = read("db/schema.sql").split("-- " + name + "\n");
    const migration = read("db/" + name);
    assert.equal(fresh.split(/^-- \d{3}_/m)[0].trim(),migration.split("end $newavely_once$;")[1].trim());
    await db.exec(previous);
    await db.transaction(tx=>tx.exec(migration));
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await scalar("has_function_privilege($1::name,'public.member_team_batch(jsonb,jsonb,jsonb)','execute')",[role]),role==="authenticated");
    }
    const row = (id, role="member") => ({id, name:"Test", authUserId:id, groupId:null, role, status:"active"});
    for (const id of [admin,owner,lead,staff,a,b,inactive,merged,deleted]) {
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status,email) values ($1,$1,'Test',$2,$3,$4)",
        [id,id===admin?"admin":id===owner?"owner":id===staff?"staff":"member",id===inactive?"inactive":"active",id===merged?"x@merged.local":null]);
    }
    await db.query("insert into deleted_auth_users(auth_user_id) values ($1)",[deleted]);
    await db.query("insert into individual_permissions(member_id,account_id,capability,status) values ($1,$1,'ministryLead','granted')",[lead]);
    await db.query("insert into app_private.worship_team_assignments values ($1,'welcome'),($2,'music')",[a,b]);
    await db.query(`update members set custom_fields='{"ministries":["특별팀","웰컴팀","행정팀"],"unrelated":"private"}' where id=$1`,[a]);
    const members = [row(a),row(b)];
    const batch = (selection,changes=null,expected=null) => scalar("public.member_team_batch($1,$2,$3)",
      [JSON.stringify(selection),changes && JSON.stringify(changes),expected && JSON.stringify(expected)]);
    for (const user of [a,staff,lead,deleted]) {
      await login(user);
      await assert.rejects(batch(members),{code:"42501"});
      await assert.rejects(batch(members,{music:true},{}),{code:"42501"});
    }
    await login(admin);
    const before = await batch(members);
    assert.deepEqual(before[a].teams,["welcome"]);
    assert.deepEqual(before[b].teams,["music"]);
    assert.ok(before[a].labels.includes("행정팀"));
    assert.ok(!JSON.stringify(before).includes("private"));
    for (const invalid of [[],[row(a),row(a)],Array.from({length:201},()=>row(crypto.randomUUID()))])
      await assert.rejects(batch(invalid),/bulk_invalid/);
    for (const invalid of [row(admin,"admin"),row(owner,"owner"),row(deleted),row(merged),{...row(inactive),status:"inactive"},{...row(b),authUserId:null}])
      await assert.rejects(batch([row(a),invalid]),/bulk_changed/);
    for (const patch of [{},{music:null},{music:"true"},{ministryLead:true},{role:true}])
      await assert.rejects(batch(members,patch,before),/bulk_invalid/);
    await assert.rejects(batch(members,{service:true}),/bulk_invalid/);
    // Force a stale second row in lock order after the first setter and its audit have run.
    const last = [a,b].sort()[1];
    await assert.rejects(batch(members,{service:true},{...before,[last]:{teams:[],labels:[]}}),/bulk_changed/);
    assert.deepEqual(await batch(members),before);
    assert.equal((await batch(members,{music:true,welcome:false},before)).count,1);
    await login(owner);
    const after = await batch(members);
    assert.deepEqual(after[a].teams,["music"]);
    assert.equal((await batch(members,{music:true},after)).count,0);
    assert.equal((await batch(members,{service:true},after)).count,2);
    await assert.rejects(batch(members,{music:false},after),/bulk_changed/);
    const final = await batch(members);
    assert.deepEqual(final[b].teams,["music","service"]);
    assert.equal((await batch([row(b)],{music:false,service:false},{[b]:final[b]})).count,1);
    assert.deepEqual((await batch(members))[b].teams,[]);
    await db.exec("reset role");
    assert.deepEqual(await scalar("(select custom_fields->'ministries' from members where id=$1)",[a]),["찬양팀","예배운영팀","특별팀","행정팀"]);
    assert.equal(await scalar("(select count(*)::int from audit_logs where action='worship.teams.assign')"),4);
    await login(admin);
    assert.equal((await batch([row(a)],{admin:false},final)).count,1);
    const clean = (await batch([row(a)]))[a];
    assert.deepEqual(clean.teams,["music","service"]);
    assert.deepEqual(clean.labels.sort(),["예배운영팀","찬양팀"].sort());
    await db.exec("reset role");
    const many = await db.query("insert into members(name,role,status) select 'Test','member','care' from generate_series(1,200) returning id");
    const batchRows = many.rows.map(({id})=>({...row(id),authUserId:null,status:"care"}));
    await login(admin);
    const snapshot = await batch(batchRows);
    assert.equal((await batch(batchRows,{groups:true},snapshot)).count,200);
    assert.equal(Object.values(await batch(batchRows)).filter(entry=>entry.teams.includes("groups")).length,200);
    await db.exec("reset role; create schema role_lab_sync");
    await db.query(`update members set custom_fields=custom_fields || jsonb_build_object(
      'role_lab',true,'role_lab_run',case when id=$1 then 'other' else 'same' end)`,[b]);
    await login(admin);
    await assert.rejects(batch(members),/bulk_changed/);
    const local = await batch([row(a)]);
    assert.equal((await batch([row(a)],{admin:true},local)).count,1);
    assert.ok((await batch([row(a)]))[a].teams.includes("admin"));
  } finally { await db.close(); }
});

test("team preview counts only real changes and actions reject incomplete or invalid snapshots", async () => {
  const id = crypto.randomUUID(), other = crypto.randomUUID();
  const rows = [id,other].map(id=>({ id, name:"Test", role:"member", status:"active", groupId:null, authUserId:null }));
  const state = { [id]:{ teams:["welcome"], labels:["예배 진행팀"] }, [other]:{ teams:["music"], labels:[] } };
  let calls=0, refresh=0, result={ data:state };
  const load = appModuleLoader({mocks:{
    "next/cache":{revalidatePath:()=>refresh++},
    "@/lib/supabase/request-auth":{ getRequestAuth: async()=>({user:{},supabase:{
      rpc:async(name,args)=>{ calls++; assert.equal(name,"member_team_batch"); assert.equal(args.p_members.length,2); return result; },
    }})},
  }});
  const {teamReview,teamTarget} = load("src/lib/member-teams.ts");
  assert.ok(!("notes" in teamTarget({...rows[0], notes:"hidden"})));
  const review = teamReview(rows,state,{music:true,welcome:false});
  assert.equal(review.length,1);
  assert.deepEqual([...review[0].after],["music"]);
  assert.deepEqual([...teamReview(rows,state,{service:false})[0].removedLabels],["service"]);
  const {loadMemberTeams,saveMemberTeams}=load("src/app/worship/team-assignment-actions.ts");
  assert.ok((await loadMemberTeams(rows)).snapshot[id]);
  result={data:{[id]:state[id]}};
  assert.equal((await loadMemberTeams(rows)).error,"wwAssignmentUnavailable");
  assert.equal((await saveMemberTeams(rows,{ministryLead:true},state)).error,"memberBulk.invalid");
  assert.equal(calls,2);
  result={error:{message:"bulk_changed"}};
  assert.equal((await saveMemberTeams(rows,{music:true},state)).error,"memberBulk.changed");
  assert.equal(refresh,0);
  result={data:{count:1}};
  assert.equal((await saveMemberTeams(rows,{music:true},state)).count,1);
  assert.equal(refresh,1);
});
