import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { permissions, roles, hasPermission } = loadTsModule("../src/lib/rbac.ts");
const { allowed, capabilities, eligibleRoles, gained, changeChoices } = loadTsModule("../src/lib/permission-center.ts");
const sql = readFileSync(new URL("../db/072_permission_requests.sql",import.meta.url),"utf8");
const schema = readFileSync(new URL("../db/schema.sql",import.meta.url),"utf8");

test("catalog covers every RBAC permission, including access lost when changing ministries", () => {
  assert.ok(schema.includes(sql.trimEnd()));
  assert.equal(new Set(capabilities).size,capabilities.length);
  for (const key of permissions) {
    assert.ok(capabilities.includes(key));
    for (const role of roles) assert.equal(allowed(role,key),hasPermission(role,key));
  }
  assert.ok(gained("welcome","assistant").includes("attendance:write"));
  assert.ok(gained("assistant","welcome").includes("new-family:write"));
  assert.ok(!eligibleRoles("bulletin").includes("owner"));
  assert.equal(changeChoices("admin","owner").length,0);
  assert.ok(!changeChoices("admin","member").includes("owner"));
  assert.deepEqual([...changeChoices("staff","member")],["assistant"]);
  assert.equal(changeChoices("member","member").length,0);
});

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");

test("ministry grants expose only their own pages and operations", () => {
  const { covers, individualKeys } = loadTsModule("../src/lib/permission-center.ts");
  const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
  const bundles = {
    attendanceCheck: ["attendance:read", "attendance:write"],
    attendanceManage: ["attendance:read", "events", "attendance:extras:read", "attendance:extras:write"],
    newFamily: ["new-family:read", "new-family:write"],
    linkManage: ["links:write", "removeLinks"],
  };
  assert.equal(individualKeys.length, 12);
  assert.ok(individualKeys.includes("ministryLead"));
  assert.equal(allowed("owner", "pastoral"), false);
  assert.equal(allowed("owner", "prayerTeam"), false);
  assert.equal(allowed("admin", "prayerTeam"), false);
  assert.ok(!getVisibleNavItems("admin").some(item => item.href === "/pastoral"));
  assert.ok(getVisibleNavItems("member", ["pastoral"]).some(item => item.href === "/pastoral"));
  for (const [task, rows] of Object.entries(bundles)) {
    assert.equal(allowed("member", task), false);
    assert.deepEqual(new Set(capabilities.filter(key => covers(task, key))), new Set([task, ...rows]));
    const visible = getVisibleNavItems("member", [task]).map(item => item.href);
    assert.equal(visible.includes("/new-family"), task === "newFamily");
    assert.equal(visible.includes("/attendance"), task.startsWith("attendance"));
    assert.ok(!visible.includes("/members") && !visible.includes("/audit"));
  }
});

test("only managers render request review, role search and account controls", () => {
  const load = appModuleLoader({mocks:{
    "./language-provider": {useLanguage: () => ({locale:"en", t:key => key})},
    "@/app/permissions/actions": {},
  }});
  const { PermissionCenter } = load("src/components/permission-center.tsx");
  for (const role of roles) {
    const manager = hasPermission(role,"roles:manage");
    const html = renderToStaticMarkup(createElement(PermissionCenter,{
      me:{id:"me",name:"Current",role}, members:[{id:"other",name:"OTHER_PERSON",role:"member"}],
      requests:[], counts:[], unavailable:false, accounts:"ACCOUNT_PANEL", inspector:"INSPECTOR",
    }));
    for (const marker of ["pcGranted","pcMissing","ACCOUNT_PANEL","pcManageTab","pcOperation",
      "OTHER_PERSON",'type="search"',"pcAllRoles","viewLinkRequests","viewAccountRestore"]) {
      assert.equal(html.includes(marker),manager,role + ": " + marker);
    }
    if (!manager) {
      assert.ok(html.includes("pcMine") && html.includes("pcRequest") && html.includes("pcCommonText"));
      assert.doesNotMatch(html,/pcRestricted|pcOwner|pcAccounts|pcReview|pcManageTab|page-view-tabs/);
      assert.equal(html.includes("pcRequest: pcFamilyManage"),role !== "welcome");
      assert.equal(html.includes("pcRequest: pcAttendanceCheck"),role !== "leader");
    }
    assert.equal(html.includes("INSPECTOR"),role === "owner");
    assert.equal(html.includes("pcRequest: pcOwner"),false);
    if (role === "member") {
      for (const key of ["pcAttendanceCheck","pcAttendanceManage","pcFamilyManage","pcLinksManage"]) {
        assert.ok(html.includes("pcRequest: " + key));
      }
      assert.doesNotMatch(html, /pcNewEdit<\/div><small>pcRestricted/);
    }
    assert.equal(html.includes("pcRequest: pcDraft"),!hasPermission(role,"roles:manage"));
  }
});

test("personal permission pages do not send other members, role counts or admin slots", async () => {
  for (const role of ["member","assistant","welcome","staff","leader"]) {
    const data = {status:"ready",currentMemberId:"me",user:{role,name:"Me"},
      groups:[{id:"group",leaderMemberId:"me"}],
      members:[{id:"other",displayName:"Other",role:"member",groupId:"group",status:"active"}]};
    const supabase = {
      from(table) {
        assert.equal(table,"permission_requests");
        return {
          select() { return this; },
          eq(column,value) {
            assert.equal(column,"member_id");
            assert.equal(value,"me");
            return this;
          },
          order() { return this; },
          limit() { return {data:[]}; },
        };
      },
      rpc(name) {
        assert.equal(name,"individual_permission_overview");
        return {data:[{member_id:"me"},{member_id:"other"}]};
      },
    };
    const load = appModuleLoader({mocks:{
      "@/lib/app-page-data":{getAppPageData:async()=>data},
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase})},
      "@/components/app-page-gate":{AppPageGate:"gate"},
      "@/components/permission-center":{PermissionCenter:"center"},
      "@/components/dashboard":{}, "@/components/role-view-inspector":{},
      "@/components/unregistered-accounts":{}, "@/lib/role-lab-config":{},
    }});
    const gate = await load("src/app/permissions/page.tsx").default();
    const props = gate.props.children(data).props;
    assert.equal(props.members.length,0);
    assert.equal(props.counts.length,0);
    assert.equal(props.accounts,null);
    assert.equal(props.inspector,null);
    assert.deepEqual(props.access,[{member_id:"me"}]);
  }
});

test("member details preserve assistant assignment within the delegated scope", () => {
  const load = appModuleLoader({mocks:{
    "./language-provider": {useLanguage: () => ({locale:"en", t:key => key})},
    "@/app/permissions/actions": {},
  }});
  const { DeputyRoleControl } = load("src/components/permission-center.tsx");
  const member = {id:"person", role:"member", status:"active", displayName:"Person", groupId:"led", email:""};
  const groups = [{id:"led", leaderMemberId:"actor"}, {id:"other", leaderMemberId:"other-staff"}];
  const render = (role, changes = {}) => renderToStaticMarkup(createElement(DeputyRoleControl, {
    me:{id:"actor", role, name:"Actor"}, member:{...member, ...changes}, groups,
  }));

  assert.match(render("staff"), /pcAssignAssistant/);
  assert.match(render("staff", {role:"assistant"}), /pcRemoveAssistant/);
  assert.equal(render("staff", {groupId:"other"}), "");
  assert.equal(render("staff", {groupId:null}), "");
  assert.match(render("leader", {groupId:"other"}), /pcAssignAssistant/);
  assert.equal(render("leader", {role:"welcome"}), "");
  assert.equal(render("leader", {status:"inactive"}), "");
  assert.equal(render("leader", {email:"person@merged.local"}), "");
  for (const role of ["owner", "admin", "assistant", "welcome", "member"]) assert.equal(render(role), "");
});

test("individual access is visible separately, not bundled with elevated roles or audit navigation", () => {
  const load = appModuleLoader({mocks:{
    "./language-provider": {useLanguage: () => ({locale:"en", t:key => key})},
    "@/app/permissions/actions": {},
  }});
  const { PermissionCenter } = load("src/components/permission-center.tsx");
  const html = renderToStaticMarkup(createElement(PermissionCenter,{
    me:{id:"me",name:"Current",role:"member"}, members:[], requests:[], counts:[], unavailable:false,
    access:[
      {id:"1",member_id:"me",capability:"calendar",status:"granted",expires_on:"2030-05-10",updated_at:"2026-12-01"},
      {id:"2",member_id:"me",capability:"bulletin",status:"pending",updated_at:"2026-12-01"},
    ],
  }));
  assert.ok(html.includes("pcIndividual") && html.includes("2030-05-10"));
  assert.ok(html.includes("pcCancel: pcDraft") && !html.includes("pcRequest: pcDraft"));
  assert.ok(html.includes("pcRequest: pcPublish") && !html.includes("pcRequest: pcManage"));
  const { getVisibleNavItems } = load("src/lib/navigation.ts");
  const nav = getVisibleNavItems("member",["sermons"]).map(item=>item.href);
  assert.ok(nav.includes("/sermons") && !nav.includes("/audit"));
});

async function withMembers(check) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema app_private;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
      grant usage on schema auth to authenticated;
      ${schema.slice(0,schema.indexOf("create table attendance_events"))}
      create function current_member_id() returns uuid language sql stable security definer as $$
        select id from members where auth_user_id=auth.uid() $$;
      create function current_member_role() returns member_role language sql stable security definer as $$
        select role from members where auth_user_id=auth.uid() and status in ('active','care') $$;
      create function is_registered_member() returns boolean language sql stable as $$select current_member_role() is not null$$;
      create table audit(action text);
      create function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) returns uuid language plpgsql as $$
        begin
          if current_setting('test.fail',true) = 'yes' then raise exception 'audit failed'; end if;
          insert into public.audit values ($1); return $3;
        end $$;
      alter table members enable row level security;
      create policy test_read on members for select to authenticated using(true);
      create policy test_update on members for update to authenticated using(current_member_role() in ('admin','owner'));
      grant select,update on members to authenticated;
    `);
    await db.exec(sql);
    const people = ["owner","admin","leader","staff","assistant","welcome","member","member","member"];
    for (const [i,role] of people.entries()) {
      await db.query("insert into auth.users values($1)",[id(i+101)]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$2,$3,$4,$5)",
        [id(i+1),id(i+101),role,role,i===8?"new":i===6?"care":"active"]);
    }
    await db.query("insert into groups(id,name,leader_member_id) values ($1,'A',$2)",[id(90),id(4)]);
    await db.query("update members set group_id=$1 where id=$2",[id(90),id(7)]);
    const as = async n => db.exec("set role authenticated; set test.uid='"+id(n+100)+"'");
    await check(db,as);
  } finally { await db.close(); }
}

test("permission decisions are scoped, auditable, transactional and bound to the original member", {timeout:120000}, () =>
  withMembers(async (db,as) => {
    const run = (op,n,from,to,ticket=null,key=null) => db.query(
      "select manage_permission_request($1,$2,$3,$4,$5,$6,'test')",[op,id(n),from,to,ticket,key]);
    const rows = async () => (await db.query("select * from permission_requests")).rows;
    const role = async n => (await db.query("select role from members where id=$1",[id(n)])).rows[0].role;
    const ask = (n,to,key) => run("request",n,"member",to,null,key);

    await as(9);
    await assert.rejects(ask(9,"welcome","new-family:read"),/access_denied/);
    await as(7);
    await assert.rejects(ask(8,"welcome","new-family:read"),/access_denied/);
    for (const key of capabilities.filter(key => !allowed("member",key) && !["publish","sheetSync","sermons","ministryLead","attendanceCheck","attendanceManage","newFamily","linkManage"].includes(key))) {
      for (const to of roles.filter(role => role !== "member")) {
        if (eligibleRoles(key).includes(to)) {
          await ask(7,to,key);
          const current = (await rows()).find(r => r.status === "pending");
          await run("cancel",7,"member",to,current.id);
        } else {
          await assert.rejects(ask(7,to,key),/invalid_transition/);
        }
      }
    }
    await assert.rejects(ask(7,"owner","attendance:write"),/invalid_transition/);
    await assert.rejects(db.exec("delete from permission_requests"),/permission denied/);
    await assert.rejects(db.exec("update permission_requests set status='approved'"),/permission denied/);
    await ask(7,"welcome","new-family:write");
    await assert.rejects(ask(7,"assistant","attendance:write"),/duplicate key/);
    const ticket = (await rows()).find(r => r.status === "pending").id;
    const decide = op => run(op,7,"member","welcome",ticket);
    for (const actor of [3,4,5,6,8]) {
      await as(actor);
      assert.equal((await rows()).length,0);
      await assert.rejects(decide("approve"),/access_denied/);
      await assert.rejects(decide("reject"),/access_denied/);
      await assert.rejects(decide("cancel"),/access_denied/);
    }
    await as(2);
    assert.equal((await rows()).length,1);
    await assert.rejects(run("approve",7,"member","admin",ticket),/stale_request/);
    await db.exec("set test.fail='yes'");
    await assert.rejects(decide("approve"),/audit failed/);
    assert.equal(await role(7),"member");
    assert.equal((await rows())[0].status,"pending");
    await db.exec("set test.fail='no'");
    await decide("approve");
    assert.equal(await role(7),"welcome");
    assert.equal((await rows()).length,0);
    await assert.rejects(decide("approve"),/stale_request/);
    await as(7);
    assert.equal((await rows()).find(r => r.id === ticket).status,"approved");
    await as(2);
    await assert.rejects(run("change",1,"owner","admin"),/access_denied/);
    await assert.rejects(run("change",7,"welcome","owner"),/access_denied/);
    await assert.rejects(run("change",2,"admin","leader"),/last_manager/);
    await db.query("update members set role='admin' where id=$1",[id(1)]);
    assert.equal(await role(1),"owner");
    await run("change",7,"welcome","member");
    await as(1);
    await assert.rejects(run("change",1,"owner","admin"),/last_manager/);
    await as(4);
    await assert.rejects(run("change",8,"member","assistant"),/access_denied/);
    await run("change",7,"member","assistant");
    await run("change",7,"assistant","member");
    await as(8);
    await ask(8,"owner","owner:manage");
    const ownerRequest = (await rows())[0].id;
    await as(2);
    assert.equal((await rows()).length,0);
    await assert.rejects(run("approve",8,"member","owner",ownerRequest),/access_denied/);
    await as(1);
    await run("reject",8,"member","owner",ownerRequest);
    assert.equal(await role(8),"member");
    await as(8);
    assert.equal((await rows())[0].status,"rejected");
    await ask(8,"admin","bulletin");
    const findPending = async () => (await rows()).find(r => r.status === "pending").id;
    await run("cancel",8,"member","admin",await findPending());
    await ask(8,"admin","calendar");
    const stale = await findPending();
    await as(2);
    await run("change",8,"member","leader");
    await run("change",8,"leader","member");
    await assert.rejects(run("approve",8,"member","admin",stale),/stale_request/);
    await db.exec("reset role");
    const actions = (await db.query("select action from audit")).rows.map(r => r.action);
    for (const action of ["member.role.update","permission.request","permission.approve","permission.reject","permission.cancel"]) {
      assert.ok(actions.includes(action));
    }
  }));

test("individual ministry access: isolated decisions, expiry, draft-only and publish-only", {timeout:120000}, () =>
  withMembers(async (db,as) => {
    const migration = readFileSync(new URL("../db/073_individual_permissions.sql",import.meta.url),"utf8");
    assert.ok(schema.includes(migration.trimEnd()));
    await db.exec(`
      create function can_manage_bulletin() returns boolean language sql stable security definer set search_path=public as
        $$ select public.current_member_role() in ('admin','owner') $$;
      create table bulletin (event_date date primary key, title text, image_path text, version int,
        content jsonb, draft_content jsonb, draft_title text, published boolean, updated_at timestamptz);
      ${schema.slice(schema.indexOf("create table calendar_events"),schema.indexOf("create table attendance_records"))}
      alter table calendar_events enable row level security;
      grant select on calendar_events to authenticated;
      create policy read_events on calendar_events for select to authenticated using(true);
      ${schema.slice(schema.indexOf("create table public.sermon_materials"),schema.indexOf("create or replace function public.save_sermon_material"))}
      alter function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) rename to audit_fixture;
      create function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb default '{}') returns uuid language sql
        as $$select public.audit_fixture($1,$2,$3,$4,$5,$6)$$;
    `);
    await db.exec(migration);
    const act = (op,n,key,ticket=null,until=null,role="member") => db.query(
      "select manage_individual_permission($1,$2,$3,$4,$5,'note',$6)",[op,id(n),key,role,ticket,until]);
    const overview = async () => (await db.query("select individual_permission_overview() as items")).rows[0].items;
    const grants = async () => (await db.query("select my_individual_permissions() as keys")).rows[0].keys;
    const draft = { time:"14:00", sections:["예배 순서","광고","말씀노트","캘린더","섬기는 사람들"].map(title=>({title,visible:true,rows:[]})) };
    const save = (version,publish,title="Test",data=draft) => db.query(
      "select save_web_bulletin($1,'2026-12-13',$2,$3,$4)",[title,JSON.stringify(data),version,publish]);
    await as(9);
    await assert.rejects(act("request",9,"calendar"),/access_denied/);
    await as(7);
    await assert.rejects(db.query("select manage_permission_request('request',$1,'member','admin',null,'calendar','test')",[id(7)]),/role_requests_retired/);
    await assert.rejects(act("request",7,"roles:manage"),/invalid_transition/);
    await act("request",7,"bulletin");
    await act("request",7,"sheetSync");
    await act("request",7,"calendar");
    await assert.rejects(act("request",7,"calendar"),/duplicate key/);
    const find = async key => (await overview()).find(row=>row.capability===key).id;
    const ticket = await find("bulletin");
    await act("cancel",7,"sheetSync",await find("sheetSync"));
    await assert.rejects(act("approve",7,"bulletin",ticket),/access_denied/);
    await as(8);
    assert.deepEqual(await overview(),[]);
    await assert.rejects(act("grant",7,"calendar"),/access_denied/);
    await as(2);
    await assert.rejects(act("grant",1,"calendar",null,null,"owner"),/access_denied/);
    await assert.rejects(act("approve",7,"calendar",ticket),/stale_request/);
    await act("reject",7,"calendar",await find("calendar"));
    await act("approve",7,"bulletin",ticket);
    await assert.rejects(act("approve",7,"bulletin",ticket),/stale_request/);
    await act("grant",8,"publish");
    await as(7);
    assert.deepEqual(await grants(),["bulletin"]);
    assert.equal((await db.query("select current_member_role() as role")).rows[0].role,"member");
    await save(0,false);
    await assert.rejects(save(1,true),/access_denied/);
    await as(8);
    await assert.rejects(save(1,false),/access_denied/);
    await assert.rejects(save(1,true,"Changed"),/saved_draft_only/);
    await assert.rejects(save(1,true,"Test",{...draft,time:"18:00"}),/saved_draft_only/);
    await save(1,true);
    await assert.rejects(save(1,true),/주보가 변경/);
    await as(2);
    await act("revoke",7,"bulletin",ticket);
    await assert.rejects(act("grant",7,"calendar",null,"2000-01-01"),/invalid_transition/);
    await act("grant",7,"calendar",null,"2099-01-01");
    await as(7);
    assert.deepEqual(await grants(),["calendar"]);
    await assert.rejects(db.query("select get_bulletin_history()"),/access_denied/);
    await db.exec("insert into calendar_events(event_date,title,created_by_member_id) values(current_date,'test',current_member_id())");
    await db.exec("reset role; update individual_permissions set expires_on=current_date-3 where capability='calendar'");
    await as(7);
    assert.deepEqual(await grants(),[]);
    await assert.rejects(db.exec("insert into calendar_events(event_date,title,created_by_member_id) values(current_date,'test',current_member_id())"),/row-level security/);
    await as(1);
    await db.exec("set test.fail='yes'");
    await assert.rejects(act("grant",7,"sermons"),/audit failed/);
    await db.exec("set test.fail='no'");
    await act("grant",7,"sermons");
    await as(7);
    const sermon = {date:"2026-12-13",title:"Title",preacher:"Name",passage:"",bibleUrl:"",manuscript:"",introduction:"",applications:"",reflections:[]};
    await db.query("select save_sermon_material(null,0,'draft',$1)",[JSON.stringify(sermon)]);
    assert.equal((await db.query("select * from sermon_materials")).rows.length,1);
    await as(8);
    assert.equal((await db.query("select * from sermon_materials")).rows.length,0);
    await as(2);
    await db.query("update members set status='inactive' where id=$1",[id(7)]);
    await db.query("update members set status='active' where id=$1",[id(7)]);
    await db.query("update members set auth_user_id=null where id=$1",[id(8)]);
    await db.query("update members set auth_user_id=$1 where id=$2",[id(108),id(8)]);
    for(const n of [7,8]) {
      await as(n);
      assert.deepEqual(await grants(),[]);
    }
  }));
