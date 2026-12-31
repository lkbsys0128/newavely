import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("year archive, protected roles, stale drafts and atomic transition", {timeout:90000}, async () => {
  const db = new PGlite();
  const get = async (expr,params=[]) => (await db.query("select (select "+expr+") as value",params)).rows[0].value;
  const [owner,admin,old,student,other,deputy,inactive,leader,oldGroup,protectedGroup] = Array.from({length:10},()=>crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth;" +
      "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;");
    await db.exec(read("test/sql/storage-fixture.sql"));
    const schema = read("db/schema.sql"), migration=read("db/127_group_years.sql");
    assert.ok(schema.includes(migration));
    assert.equal(schema.indexOf(migration),schema.lastIndexOf(migration));
    assert.ok(schema.indexOf(migration) < schema.indexOf(read("db/128_worship_cue.sql")));
    await db.exec(schema.slice(0,schema.indexOf(migration)));
    await db.query("insert into groups(id,name) values($1,'A'),($2,'공동체 리더')",[oldGroup,protectedGroup]);
    for(const [i,id] of [owner,admin,old,student,other,deputy,inactive,leader].entries()){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status,group_id) values($1,$1,$2,$3,$4,$5)",
        [id,"Person "+i,["owner","admin","staff","member","welcome","assistant","member","leader"][i],
          id===inactive?"inactive":"active",id===leader?protectedGroup:id===admin?null:oldGroup]);
    }
    await db.query("update groups set leader_member_id=$1 where id=$2",[old,oldGroup]);
    await db.exec("insert into attendance_events(title,event_date) values ('순모임','2026-01-04')");
    await db.query("insert into attendance_records(event_id,member_id,status,note) select id,$1,'present','private' from attendance_events",[student]);
    await db.transaction(tx=>tx.exec(migration));
    const recovery=read("db/129_restore_group_year.sql");
    assert.ok(schema.includes(recovery));
    assert.ok(schema.indexOf(recovery)>schema.indexOf(read("db/128_worship_cue.sql")));
    await db.transaction(tx=>tx.exec(read("db/128_worship_cue.sql")));
    await db.transaction(tx=>tx.exec(recovery));
    const welcomeLeaders=read("db/130_welcome_group_leaders.sql");
    assert.ok(schema.includes(welcomeLeaders));
    assert.ok(schema.indexOf(welcomeLeaders)>schema.indexOf(recovery));
    await db.transaction(tx=>tx.exec(welcomeLeaders));
    const saveGuard=read("db/131_group_year_draft_save_guard.sql");
    assert.ok(schema.indexOf(saveGuard)>schema.indexOf(welcomeLeaders));
    assert.equal(schema.indexOf(saveGuard),schema.lastIndexOf(saveGuard));
    const planBefore=await get("to_jsonb(p) from app_private.group_year_plan p");
    await db.transaction(tx=>tx.exec(saveGuard));
    const revisionFile="139_revise_group_year.sql";
    const reviseSql=read("db/"+revisionFile);
    assert.ok(reviseSql.startsWith(migrationGuard(revisionFile)));
    assert.ok(schema.includes(reviseSql.slice(migrationGuard(revisionFile).length).trim()));
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[])");
    await db.transaction(tx=>tx.exec(reviseSql));
    assert.deepEqual(await get("to_jsonb(p) from app_private.group_year_plan p"),planBefore);
    const staffFile="149_staff_group_year_drafts.sql";
    const staffSql=read("db/"+staffFile);
    assert.ok(staffSql.startsWith(migrationGuard(staffFile)));
    assert.ok(schema.includes(staffSql.slice(migrationGuard(staffFile).length).trim()));
    await db.transaction(tx=>tx.exec(staffSql));
    assert.deepEqual(await get("to_jsonb(p) from app_private.group_year_plan p"),planBefore);
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'app_private.year_editor()','EXECUTE')",[role]),false);
    }

    const transitionFile="150_group_year_transition_guard.sql";
    const transitionSql=read("db/"+transitionFile);
    assert.ok(transitionSql.startsWith(migrationGuard(transitionFile)));
    assert.ok(schema.includes(transitionSql.slice(migrationGuard(transitionFile).length).trim()));
    await db.transaction(tx=>tx.exec(transitionSql));
    assert.deepEqual(await get("to_jsonb(p) from app_private.group_year_plan p"),planBefore);

    // PGlite alone accepts an UPDATE without a WHERE clause. Check the installed SQL too.
    for (const [signature, count] of [
      ["app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[])", 2],
      ["public.manage_group_year(int,uuid,text,text,jsonb,text,text[])", 1],
      ["public.restore_group_year(uuid,uuid,text)", 1],
    ]) {
      const source=await get("prosrc from pg_proc where oid=$1::regprocedure",[signature]);
      const writes=source.match(/update\s+app_private\.group_year_plan\s+set\s+[^;]+;/gi) ?? [];
      assert.equal(writes.length,count,signature);
      for (const write of writes) {
        assert.match(write,/\bwhere\s+singleton\s*=\s*true\b[^;]*\brevision\s*=/i,signature);
      }
    }
    const body=await get("prosrc from pg_proc where oid='app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[])'::regprocedure");
    assert.match(body,/update\s+app_private\.group_year_plan\s+set\s+draft\s*=\s*p_rows[^;]*\bwhere\s+singleton\s*=\s*true\s+and\s+revision\s*=\s*p_revision\s*;/i);
    await db.exec("update app_private.space_policy set enabled=true");
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[])','EXECUTE')",[role]),false);
      assert.equal(await get("has_function_privilege($1,'app_private.group_restore_basis(jsonb,jsonb)','EXECUTE')",[role]),false);
    }
    for (const signature of ["restore_group_year(uuid,uuid,text)","read_group_year(uuid)", "manage_group_year(int,uuid,text,text,jsonb,text,text[])",
      "revise_group_year(int,uuid,text,text,jsonb,jsonb)"]) {
      for (const role of ["anon","authenticated","service_role"]) {
        assert.equal(await get("has_function_privilege($1,$2,'EXECUTE')",[role,signature]),role==="authenticated");
      }
    }
    const undo=(state,id=state.restore?.archive,confirm="2026")=>get("restore_group_year($1,$2,$3)",[id,state.revision,confirm]);
    const prayers=()=>get("my_group_prayers($1,$1,'group_prayers','{}')",[student]);
    const view=()=>get("read_group_year()");
    const archive=id=>get("read_group_year($1)",[id]);
    const save=(s,rows)=>get("manage_group_year($1,$2,$3,'save',$4::jsonb,null,array['A'])",[s.year+1,s.revision,s.basis,JSON.stringify(rows)]);
    const activate=(s,confirm='2027')=>get("manage_group_year($1,$2,$3,'activate',null,$4)",[s.year+1,s.revision,s.basis,confirm]);
    await db.exec("set role anon");
    await assert.rejects(view(),/permission denied/);
    await login(student);
    await assert.rejects(view(),/forbidden/);
    await assert.rejects(get("count(*) from app_private.group_year_history"),/permission denied/);
    await get("my_group_prayers($1,$1,'group_prayer_share',$2)",[student,{scope:(await prayers()).scope,consent:true,body:"old group only"}]);
    assert.equal((await prayers()).items.length,1);
    await login(admin);
    let first=await view();
    const snapshot=await archive(first.archives[0].id);
    assert.equal(snapshot.groups[0].rate,20);
    assert.equal(snapshot.members.length,5);
    assert.equal(first.members.length,6);
    assert.equal(first.excluded,1);
    assert.doesNotMatch(JSON.stringify(snapshot),/private|email|phone/);
    const rows=first.members.map(({id})=>({id,group:id===admin?"":"A",
      duty:id===admin?"hold":id===student?"staff":id===old?"assistant":"member"}));
    // A staff save may propose cross-group assignments and roles, but cannot change live state.
    const desired=rows.slice(1);
    await login(old);
    const staffFirst=await view();
    assert.equal(staffFirst.draftOnly,true);
    assert.equal(staffFirst.owner,false);
    assert.deepEqual(staffFirst.archives,[]);
    assert.equal(staffFirst.restore,null);
    assert.doesNotMatch(JSON.stringify(staffFirst),/private|email|phone|auth_user_id/);
    await assert.rejects(archive(first.archives[0].id),/forbidden/);
    await assert.rejects(get("count(*) from app_private.group_year_plan"),/permission denied/);
    const staffSaved=await save(staffFirst,desired);
    assert.equal(staffSaved.draftOnly,true);
    assert.deepEqual(staffSaved.draft,desired);
    await assert.rejects(save(staffFirst,desired),/stale/);
    await assert.rejects(activate(staffSaved),/forbidden/);
    await assert.rejects(undo(staffSaved,first.archives[0].id),/forbidden/);
    await assert.rejects(get("revise_group_year($1,$2,$3,$4,$5,$6)",[staffSaved.year,staffSaved.revision,
      staffSaved.basis,String(staffSaved.year),JSON.stringify([]),JSON.stringify([])]),/forbidden/);
    await login(admin);
    first=await view();
    assert.deepEqual(first.draft,desired);
    assert.equal(first.members.find(m=>m.id===old).role,"staff");
    assert.equal(first.groups[0].leaderId,old);
    assert.equal(first.year,2026);
    assert.equal(first.archives.length,1);
    await login(deputy);
    await assert.rejects(view(),/forbidden/);
    await assert.rejects(save(first,desired),/forbidden/);
    await login(leader);
    await assert.rejects(view(),/forbidden/);
    await assert.rejects(save(first,desired),/forbidden/);
    await login(inactive);
    await assert.rejects(view(),/forbidden/);
    await login(admin);

    await assert.rejects(save(first,[...rows,rows[0]]),/invalid/);
    await assert.rejects(save(first,[{id:inactive,group:"A",duty:"member"}]),/invalid/);
    const incomplete=await save(first,rows.slice(1));
    assert.notEqual(incomplete.revision,first.revision);
    assert.deepEqual(incomplete.draft,rows.slice(1));
    await assert.rejects(save(first,rows),/stale/);
    assert.deepEqual((await view()).draft,incomplete.draft);
    await assert.rejects(activate(incomplete),/owner required/);
    await login(owner);
    await assert.rejects(activate(incomplete),/invalid/);
    const conflict=await save(incomplete,rows.map(r=>r.id===old?{...r,duty:"staff"}:r));
    await assert.rejects(activate(conflict),/invalid/);
    const draft=await save(conflict,rows);
    await assert.rejects(activate(draft,'2028'),/invalid/);
    await db.query("update members set name='Changed' where id=$1",[student]);
    assert.equal((await view()).stale,true);
    await assert.rejects(activate(draft),/stale/);
    assert.equal(await get("group_id from members where id=$1",[student]),oldGroup);
    const denied=await save(await view(),rows.map(r=>r.id===other?{...r,duty:"assistant"}:r));
    await assert.rejects(activate(denied),/invalid/);
    const approved=await save(denied,rows);
    assert.equal(approved.restore,null);
    await assert.rejects(undo(approved,first.archives[0].id),/stale/);
    await login(student);
    await assert.rejects(archive(first.archives[0].id),/forbidden/);
    await assert.rejects(activate(approved),/forbidden/);
    await login(owner);
    // A failure after groups and members change must also roll back the closing archive.
    await db.exec("reset role; create function fail_transition() returns trigger language plpgsql as $$begin raise exception 'stop switch'; end$$; create trigger fail_switch before update of active_year on app_private.group_year_plan for each row execute function fail_transition()");
    await login(owner);
    await assert.rejects(activate(approved),/stop switch/);
    assert.equal((await view()).archives.length,1);
    assert.equal(await get("group_id from members where id=$1",[student]),oldGroup);
    await db.exec("reset role; drop trigger fail_switch on app_private.group_year_plan");
    // Even a silently skipped recovery write must roll back the activation.
    await db.exec(`create function skip_recovery() returns trigger language plpgsql as $$begin return null; end$$;
      create trigger skip_recovery before update of recovery on app_private.group_year_plan for each row execute function skip_recovery()`);
    await login(owner);
    await assert.rejects(activate(approved),{code:"40001"});
    assert.deepEqual(await view(),approved);
    await db.exec("reset role; drop trigger skip_recovery on app_private.group_year_plan");
    await login(owner);
    const next=await activate(approved);
    await assert.rejects(activate(approved),/stale/);
    assert.equal(next.year,2027);
    assert.equal(next.draft,null);
    assert.equal(next.archives.length,2);
    assert.deepEqual(await archive(first.archives[0].id),snapshot);
    assert.equal(next.groups.length,1);
    assert.notEqual(next.groups[0].id,oldGroup);
    assert.equal(next.groups[0].leaderId,student);
    for (const [id,role] of [[old,'assistant'],[owner,'owner'],[deputy,'member'],[other,'welcome'],[student,'staff']])
      assert.equal(next.members.find(m=>m.id===id).role,role);
    assert.equal(await get("group_id from members where id=$1",[leader]),protectedGroup);
    assert.equal(await get("count(*)::int from groups"),2);
    assert.equal(await get("count(*)::int from get_public_dashboard_groups()"),2);
    await assert.rejects(db.query("update members set group_id=$1 where id=$2",[oldGroup,student]),/obsolete/);
    await login(student);
    assert.equal((await prayers()).items.length,0);
    await db.exec("reset role");
    assert.equal(await get("count(*)::int from app_private.group_prayers where member=$1",[student]),1);
    assert.equal(await get("count(*)::int from attendance_records where note='private'"),1);
    assert.equal(await get("count(*)::int from app_private.inbox_arrivals"),1);
    assert.equal(await get("count(*)::int from audit_logs where action='groups.year.activate'"),1);
    assert.equal(next.restore.blocked,null);
    assert.equal(next.restore.excluded,1);
    assert.equal(next.restore.unassigned,1);
    assert.equal(next.restore.changes.length,3);
    assert.equal(next.restore.archive,next.archives.find(a=>a.final).id);
    await login(admin);
    assert.equal((await view()).restore,null);
    await assert.rejects(undo(next),/owner required/);
    await login(student);
    await assert.rejects(undo(next),/forbidden/);
    await login(owner);
    await assert.rejects(undo(next,first.archives[0].id),/stale/);
    await assert.rejects(undo(next,next.restore.archive,"2027"),/invalid/);
    await assert.rejects(undo({...next,revision:approved.revision}),/stale/);
    // Changes not visible in the new year's active roster are still protected.
    await db.exec("reset role");
    await db.query("update members set role='assistant' where id=$1",[inactive]);
    await login(owner);
    assert.equal((await view()).restore.blocked,"changed");
    await assert.rejects(undo(next),/stale/);
    await db.exec("reset role");
    await db.query("update members set role='member' where id=$1",[inactive]);
    await db.exec("create trigger fail_restore before update of active_year on app_private.group_year_plan for each row execute function fail_transition()");
    await login(owner);
    await assert.rejects(undo(next),/stop switch/);
    assert.deepEqual(await view(),next);
    await db.exec("reset role; drop trigger fail_restore on app_private.group_year_plan");
    await login(owner);
    const back=await undo(next);
    assert.equal(back.year,2026);
    assert.equal(back.restore,null);
    assert.equal(back.archives.length,3);
    assert.equal(back.archives.filter(a=>a.beforeRestore).length,1);
    assert.equal(back.archives.filter(a=>a.reversed).length,1);
    assert.deepEqual(back.groups,approved.groups);
    assert.deepEqual(back.members,approved.members);
    assert.deepEqual(back.draft,approved.draft);
    assert.deepEqual(back.names,approved.names);
    assert.equal(back.stale,false);
    assert.deepEqual(await archive(first.archives[0].id),snapshot);
    assert.equal(await get("group_id from members where id=$1",[inactive]),oldGroup);
    assert.equal(await get("group_id from members where id=$1",[leader]),protectedGroup);
    assert.equal(await get("count(*)::int from get_public_dashboard_groups()"),2);
    await assert.rejects(undo(next),/stale/);
    await login(student);
    assert.equal((await prayers()).items.length,0);
    await db.exec("reset role");
    assert.equal(await get("count(*)::int from app_private.group_prayers where member=$1",[student]),1);
    assert.equal(await get("count(*)::int from attendance_records where note='private'"),1);
    assert.equal(await get("count(*)::int from app_private.inbox_arrivals"),1);
    assert.equal(await get("count(*)::int from audit_logs where action='groups.year.restore'"),1);
    await login(owner);
    const again=await activate(back);
    assert.notEqual(again.restore.archive,next.restore.archive);
    assert.notEqual(again.groups[0].id,next.groups[0].id);
    await assert.rejects(undo(again,next.restore.archive),/stale/);
    const second=await undo(again);
    assert.equal(second.archives.length,5);
    // A welcome leader keeps the same account access through activation and rollback.
    const welcomeRows=rows.map(r=>r.id===student||r.id===old?{...r,duty:"member"}:r.id===other?{...r,duty:"staff"}:r);
    const welcomeDraft=await save(second,welcomeRows);
    const welcomeYear=await activate(welcomeDraft);
    assert.equal(welcomeYear.groups[0].leaderId,other);
    assert.equal(welcomeYear.members.find(m=>m.id===old).role,"member");
    assert.equal(welcomeYear.members.find(m=>m.id===other).groupId,welcomeYear.groups[0].id);
    assert.equal(welcomeYear.members.find(m=>m.id===other).role,"welcome");
    assert.equal(welcomeYear.restore.changes.some(c=>c.name==="Person 4"),false);
    await login(other);
    await assert.rejects(view(),/forbidden/);
    await login(owner);
    const restored=await undo(welcomeYear);
    assert.equal(restored.groups[0].leaderId,old);
    assert.equal(restored.members.find(m=>m.id===old).role,"staff");
    assert.equal(restored.members.find(m=>m.id===other).role,"welcome");
    assert.deepEqual(restored.draft,welcomeRows);
    await db.query("update members set status='new' where id=$1",[other]);
    const newcomer=await save(await view(),welcomeRows);
    await assert.rejects(activate(newcomer),/invalid/);
    await db.query("update members set status='active' where id=$1",[other]);
    const third=await activate(await save(await view(),rows));
    const future=await save(third,rows);
    assert.equal(future.restore.blocked,"draft");
    await assert.rejects(undo(future),/stale/);
    await assert.rejects(undo(third),/stale/);
    assert.deepEqual((await view()).draft,rows);
    const {openLivePlan,liveGroups,defaultToLive,review}=appModuleLoader()("src/lib/group-years.ts");
    assert.equal(defaultToLive(third),true);
    assert.equal(defaultToLive(future),false);
    const reopened=openLivePlan(future);
    const {liveChanges}=appModuleLoader()("src/lib/group-years.ts");
    assert.equal(liveChanges(future,reopened).moves.length,0);
    const byId=(a,b)=>a.id.localeCompare(b.id);
    assert.deepEqual(structuredClone(reopened.rows).sort(byId), [...rows].sort(byId));
    const live=liveGroups(reopened);
    const revise=(s,assignments,groups=live,confirm="2027")=>get("revise_group_year($1,$2,$3,$4,$5,$6)",
      [s.year,s.revision,s.basis,confirm,JSON.stringify(groups),JSON.stringify(assignments)]);
    const changed=rows.map(r=>r.id===student?{...r,duty:"member"}:r.id===old?{...r,duty:"staff"}:r);
    assert.equal(liveChanges(future,{...reopened,rows:changed}).moves.length,2);
    await login(student);
    await assert.rejects(revise(future,changed),/forbidden/);
    await login(admin);
    assert.equal(review({...future,owner:false},{...reopened,rows:changed}).ready,true);
    await assert.rejects(revise(future,changed.map(r=>r.id===owner?{...r,group:"",duty:"hold"}:r)),/owner required/);
    await assert.rejects(revise(future,changed,live,"2028"),/invalid/);
    await assert.rejects(revise(future,changed,[{name:"A",id:oldGroup}]),/invalid/);
    await assert.rejects(revise(future,changed.slice(1)),/invalid/);
    await assert.rejects(revise(future,changed.map(r=>r.id===old?{...r,duty:"member"}:r)),/invalid leader/);
    await assert.rejects(revise({...future,basis:"old"},changed),/stale/);
    const revised=await revise(future,changed);
    assert.equal(revised.year,2027);
    assert.equal(revised.groups[0].id,third.groups[0].id);
    assert.equal(revised.groups[0].leaderId,old);
    assert.equal(revised.members.find(m=>m.id===student).role,"member");
    assert.equal(revised.members.find(m=>m.id===old).role,"staff");
    assert.equal(revised.members.find(m=>m.id===other).role,"welcome");
    assert.equal(revised.members.find(m=>m.id===owner).role,"owner");
    assert.deepEqual(revised.archives,third.archives);
    assert.deepEqual(revised.draft,rows);
    assert.equal(revised.stale,true);
    await assert.rejects(revise(future,rows),/stale/);
    await login(student);
    await get("my_group_prayers($1,$1,'group_prayer_share',$2)",[student,{scope:(await prayers()).scope,consent:true,body:"stay private"}]);
    await login(owner);
    const split=changed.map(r=>r.id===student?{...r,duty:"staff",group:"B"}:r);
    const expanded=await revise(revised,split,[...live,{name:"B",id:null}]);
    assert.equal(expanded.groups.length,2);
    assert.equal(expanded.groups.find(g=>g.name==="A").leaderId,old);
    assert.equal(expanded.members.find(m=>m.id===old).role,"staff");
    await login(student);
    assert.equal((await prayers()).items.length,0);
    await login(owner);
    const united=await revise(expanded,changed);
    assert.equal(united.groups.length,1);
    assert.equal(united.groups[0].id,third.groups[0].id);
    await login(student);
    assert.equal((await prayers()).items.length,0);
    await db.exec("reset role");
    assert.equal(await get("count(*)::int from attendance_records where note='private'"),1);
    assert.equal(await get("count(*)::int from audit_logs where action='groups.year.revise'"),3);
  } finally {await db.close();}
});

test("manual planning keeps namesakes distinct, saves empty groups and requires explicit holds", () => {
  const {prepareDraft,move,review,validName}=appModuleLoader()("src/lib/group-years.ts");
  const data={owner:true,groups:[{id:"g",name:"A",leaderId:"1"}],
    members:[{id:"1",name:"Same",role:"staff",groupId:"g"},{id:"2",name:"Same",role:"member",groupId:null}]};
  let draft=prepareDraft(data,"current");
  assert.equal(review(data,draft).missing,1);
  assert.equal(review(data,draft).ready,false);
  draft=move(draft,"2","A","staff");
  assert.equal(review(data,draft).leaders.length,1);
  draft=move(draft,"2","","hold");
  assert.equal(review(data,draft).ready,true);
  assert.equal(draft.rows[0].group,"A");
  assert.equal(draft.rows[1].group,"");
  const saved=prepareDraft({...data,names:["A","B"],draft:draft.rows});
  assert.equal(review(data,saved).leaders[0],"B");
  assert.equal(validName(["ABC"],"a bc"),false);
  for (const name of ["#hold","공동체 리더","미배정","보류","  "]) assert.equal(validName([],name),false);
  const refreshed=prepareDraft({...data,members:[...data.members,{id:"3",role:"member"}],names:["A"],draft:draft.rows});
  assert.equal(review(data,refreshed).missing,1);
  assert.equal(review(data,refreshed).held,1);
});

test("restore posts only the selected closing, plan version and typed year", async () => {
  const calls = [], invalidations = [];
  let result = { data: { year: 2026 } };
  const supabase = { rpc: async (name, params) => { calls.push([name,params]); return result; } };
  const load = appModuleLoader({mocks:{
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: {id:"test"}, supabase }) },
    "next/cache": { revalidatePath: (...args) => invalidations.push(args) },
  }});
  const { manageYear } = load("src/app/groups/years/actions.ts");
  const input = { action:"restore", archive:crypto.randomUUID(), revision:crypto.randomUUID(), confirm:"2026" };
  assert.equal(await manageYear({...input,rows:[]}),"error");
  assert.equal(await manageYear({...input,confirm:""}),"error");
  assert.equal(calls.length,0);
  assert.equal((await manageYear(input)).year,2026);
  assert.equal(calls[0][0],"restore_group_year");
  assert.deepEqual({...calls[0][1]},{ p_archive:input.archive,p_revision:input.revision,p_confirm:"2026" });
  result={error:{code:"40001"}};
  assert.equal(await manageYear(input),"stale");
  result={error:{code:"42501"}};
  assert.equal(await manageYear(input),"denied");
  result={error:{code:"21000",message:"UPDATE requires a WHERE clause"}};
  assert.equal(await manageYear(input),"blocked");
  result={error:{code:"21000",message:"cardinality violation"}};
  assert.equal(await manageYear(input),"error");
  assert.deepEqual(invalidations,[["/","layout"]]);
  result={data:{year:2027}};
  const revision={action:"revise",year:2027,confirm:"2027",basis:"a".repeat(32),revision:crypto.randomUUID(),
    groups:[{id:crypto.randomUUID(),name:"A"}],rows:[{id:crypto.randomUUID(),group:"A",duty:"staff"}]};
  assert.equal(await manageYear({...revision,confirm:""}),"error");
  assert.equal((await manageYear(revision)).year,2027);
  assert.equal(calls.at(-1)[0],"revise_group_year");
  assert.deepEqual(structuredClone(calls.at(-1)[1]),{p_year:2027,p_revision:revision.revision,p_basis:revision.basis,
    p_groups:revision.groups,p_rows:revision.rows,p_confirm:"2027"});
});

test("selecting leaders creates one distinct group each, without changing live members or prior drafts", () => {
  const {prepareDraft,addLeaderGroups,assignMembers,review,move}=appModuleLoader()("src/lib/group-years.ts");
  const members = ["김하늘","김하늘","박서준","이예림","윤선우","강유나"].map((name,i) => ({
    name,id:String(i),role:i===4?"welcome":"member",status:i===5?"new":"active",groupId:null,
  }));
  const state = {members,groups:[],owner:true};
  const empty = prepareDraft(state);
  const first = addLeaderGroups(empty,members,["1","1","5","unknown"]);
  assert.deepEqual([...first.names],["김하늘 순"]);
  assert.deepEqual({...first.rows[1]},{id:"1",group:"김하늘 순",duty:"staff"});
  assert.deepEqual(empty,prepareDraft(state));
  const placed = assignMembers(first,first.names[0],["0","2","3","3"]);
  const second = addLeaderGroups(placed,members,["1","0"]);
  assert.deepEqual([...second.names],["김하늘 순","김하늘 순 2"]);
  assert.equal(placed.rows[0].group,first.names[0]);
  assert.equal(second.rows[0].group,second.names[1]);
  assert.equal(second.rows[0].duty,"staff");
  assert.equal(members[0].role,"member");
  const held = move(second,"4","","hold");
  assert.equal(assignMembers(held,"missing",["5"]),held);
  const done = assignMembers(held,second.names[1],["0","2","4","5"]);
  assert.deepEqual(done.rows.slice(0,5),held.rows.slice(0,5));
  assert.equal(review(state,done).ready,true);
  assert.deepEqual(structuredClone(prepareDraft({...state,names:done.names,draft:done.rows})),structuredClone(done));
  const full = addLeaderGroups({...empty,names:Array.from({length:99},(_,i)=>String(i))},members,["0","1"]);
  assert.equal(full.names.length,100);
  assert.equal(full.rows[1].duty,"member");
});

test("welcome members can lead an annual group without becoming deputies or losing their role", () => {
  const {prepareDraft,addLeaderGroups,canLead,review}=appModuleLoader()("src/lib/group-years.ts");
  for (const status of ["active","care"]) {
    const member={id:"w",name:"윤선우",role:"welcome",status,groupId:"g"};
    const state={members:[member],groups:[{id:"g",name:"A",leaderId:"w"}],owner:true};
    assert.equal(canLead(member,"staff"),true);
    assert.equal(canLead(member,"assistant"),false);
    assert.equal(canLead({...member,status:"new"},"staff"),false);
    const draft=addLeaderGroups(prepareDraft(state),state.members,["w","w"]);
    assert.deepEqual([...draft.names],["윤선우 순"]);
    assert.equal(draft.rows[0].duty,"staff");
    assert.equal(review(state,draft).ready,true);
    assert.equal(review(state,draft).changes.length,0);
    assert.equal(review(state,prepareDraft(state,"current")).ready,true);
    assert.equal(member.role,"welcome");
  }
});
