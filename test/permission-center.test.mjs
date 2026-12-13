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
  assert.ok(schema.trimEnd().endsWith(sql.trimEnd()));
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

test("only managers render request review, role search and account controls", () => {
  const load = appModuleLoader({mocks:{
    "./language-provider": {useLanguage: () => ({locale:"en", t:key => key})},
    "@/app/permissions/actions": {},
  }});
  const { PermissionCenter } = load("src/components/permission-center.tsx");
  for (const role of roles) {
    const html = renderToStaticMarkup(createElement(PermissionCenter,{
      me:{id:"me",name:"Current",role}, members:[], requests:[], counts:[], unavailable:false,
      accounts:"ACCOUNT_PANEL", inspector:role === "owner" ? "INSPECTOR" : null,
    }));
    assert.ok(html.includes("pcGranted") && html.includes("pcMissing"));
    assert.equal(html.includes("ACCOUNT_PANEL"),hasPermission(role,"roles:manage"));
    assert.equal(html.includes("pcManageTab"),hasPermission(role,"roles:manage"));
    assert.equal(html.includes('type="search"'),hasPermission(role,"members:write"));
    assert.equal(html.includes("INSPECTOR"),role === "owner");
    assert.equal(html.includes("pcRequest: pcOwner"),role !== "owner");
  }
});

test("permission decisions are scoped, auditable, transactional and bound to the original member", {timeout:120000}, async () => {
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
    const run = (op,n,from,to,ticket=null,key=null) => db.query(
      "select manage_permission_request($1,$2,$3,$4,$5,$6,'test')",[op,id(n),from,to,ticket,key]);
    const rows = async () => (await db.query("select * from permission_requests")).rows;
    const role = async n => (await db.query("select role from members where id=$1",[id(n)])).rows[0].role;
    const ask = (n,to,key) => run("request",n,"member",to,null,key);

    await as(9);
    await assert.rejects(ask(9,"welcome","new-family:read"),/access_denied/);
    await as(7);
    await assert.rejects(ask(8,"welcome","new-family:read"),/access_denied/);
    for (const key of capabilities.filter(key => !allowed("member",key))) {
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
  } finally { await db.close(); }
});
