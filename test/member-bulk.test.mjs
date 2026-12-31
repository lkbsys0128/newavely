import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationGuard } from "../scripts/migration-guard.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { canBulkEdit, memberChanges, memberSnapshot, blockedLeaderChange } = loadTsModule("../src/lib/member-bulk.ts");

test("bulk selection and review distinguish unchanged fields from intentional unassignment", () => {
  const m = { id:"a", role:"member", status:"active", groupId:"g", email:"", notes:"private", phone:"hidden" };
  assert.equal(canBulkEdit(m), true);
  for (const props of [{role:"admin"}, {role:"owner"}, {email:"x@merged.local"}, {authUserId:"id",status:"new"}]) {
    assert.equal(canBulkEdit({...m,...props}), false);
  }
  assert.deepEqual([...memberChanges(m, {groupId:null,status:"active",baptismStatus:undefined})],["groupId"]);
  assert.equal(blockedLeaderChange(m,{groupId:null},new Set(["a"])),true);
  assert.equal(blockedLeaderChange(m,{status:"care"},new Set(["a"])),false);
  assert.equal(JSON.stringify(memberSnapshot(m)).includes("private"),false);
});

test("bulk_edit_members validates every target, uses RLS and rolls back writes and audits together", {timeout:90000}, async () => {
  const file = "156_bulk_edit_members.sql";
  const migration = read("db/" + file);
  const schema = read("db/schema.sql");
  assert.ok(schema.includes(migration.slice(migrationGuard(file).length).trim()));
  const db = new PGlite();
  const [admin,owner,staff,a,b,pending,merged,group] = Array.from({length:8},()=>crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  const edit = (members,patch) => db.query("select public.bulk_edit_members($1,$2) as count",
    [JSON.stringify(members),JSON.stringify(patch)]);
  const row = (id,role="member") => ({id, name:"동명", authUserId:id, role, status:"active", groupId:null, baptismStatus:"미입력"});
  const first = row(a), second = row(b);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(schema.slice(0,schema.indexOf(migration.slice(migrationGuard(file).length).trim())));
    await db.transaction(tx=>tx.exec(migration));
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal((await db.query("select has_function_privilege($1::name,'public.bulk_edit_members(jsonb,jsonb)','execute') as allowed",[role])).rows[0].allowed, role==="authenticated");
    }
    for (const [id,role] of [[admin,"admin"],[owner,"owner"],[staff,"staff"],[a,"member"],[b,"member"],[pending,"member"],[merged,"member"]]) {
      await db.query("insert into auth.users(id) values ($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status,email,care_notes) values ($1,$1,'동명',$2,$3,$4,'private')",
        [id,role,id===pending?"new":"active",id===merged?"x@merged.local":null]);
    }
    await db.query("insert into groups(id,name) values ($1,'A')",[group]);
    for (const id of [a,staff,pending]) {
      await login(id);
      await assert.rejects(edit([second],{status:"inactive"}),{code:"42501"});
    }
    await login(admin);
    for (const patch of [{},{role:"admin"},{status:null},{baptismStatus:"arbitrary"},{status:"unknown"}]) {
      await assert.rejects(edit([first],patch),/bulk_invalid/);
    }
    await assert.rejects(edit([first,first],{status:"inactive"}),/bulk_invalid/);
    for (const invalid of [row(owner,"owner"),row(admin,"admin"),row(merged),{...row(pending),status:"new"},
      {...second,status:"inactive"},row(crypto.randomUUID())]) {
      await assert.rejects(edit([first,invalid],{status:"care"}),/bulk_changed/);
    }
    await assert.rejects(edit([first],{groupId:crypto.randomUUID()}),/bulk_changed/);
    const graduate = {...row(crypto.randomUUID()), status:"new", authUserId:null};
    await db.exec("reset role");
    await db.query("insert into members(id,name,status) values ($1,'동명','new')",[graduate.id]);
    await db.query("insert into new_family_applicants(source_key,source_row_number,name,status,converted_member_id,converted_at) values ('graduate',1,'동명','completed',$1,now())",[graduate.id]);
    await login(admin);
    await assert.rejects(edit([graduate],{groupId:group}),/bulk_activation/);
    assert.deepEqual((await db.query("select status,group_id from members where id=$1",[graduate.id])).rows[0],{status:"new",group_id:null});
    const patch = {groupId:group,baptismStatus:"교회 처음",status:"care"};
    assert.equal((await edit([first,second],patch)).rows[0].count,2);
    await login(owner);
    const revised = [{...first,...patch},{...second,...patch}];
    assert.equal((await edit(revised,patch)).rows[0].count,0);
    await db.exec("reset role");
    const logs = (await db.query("select before_data,after_data,metadata from audit_logs where action='member.update'")).rows;
    assert.equal(logs.length,2);
    assert.equal(logs[0].metadata.batchId,logs[1].metadata.batchId);
    assert.ok(!JSON.stringify(logs).includes("private"));
    await db.query("update groups set leader_member_id=$1 where id=$2",[b,group]);
    await login(owner);
    await assert.rejects(edit(revised,{groupId:null}),/bulk_leader/);
    assert.equal((await edit([revised[0]],{groupId:null,status:"inactive"})).rows[0].count,1);
    await db.exec("reset role; alter table audit_logs add constraint reject_log check(action <> 'member.update') not valid");
    await login(admin);
    const inactive = {...revised[0],status:"inactive",groupId:null};
    await assert.rejects(edit([inactive],{status:"active"}),{code:"23514"});
    await db.exec("reset role");
    assert.deepEqual((await db.query("select status,group_id,baptism_status,care_notes from members where id=$1",[a])).rows[0],
      {status:"inactive",group_id:null,baptism_status:"교회 처음",care_notes:"private"});
    await db.exec("alter table audit_logs drop constraint reject_log; create schema role_lab_sync;");
    await login(admin);
    await assert.rejects(edit([inactive],{status:"active"}),/bulk_denied/);
    await db.exec(`reset role; update members set custom_fields='{"role_lab":true,"role_lab_run":"a"}' where role='admin'`);
    await login(admin);
    await assert.rejects(edit([inactive],{status:"active"}),/bulk_changed/);
    await db.exec(`reset role; update members set custom_fields='{"role_lab":true,"role_lab_run":"a"}' where status='inactive'`);
    await login(admin);
    assert.equal((await edit([inactive],{status:"active"})).rows[0].count,1);
    // The lab grants updates on selected columns of editable fixtures only, never on the admin or groups.
    await db.exec(`reset role;
      revoke update on members,groups from authenticated;
      grant update(status,group_id,baptism_status,updated_at) on members to authenticated;
      create policy lab_member_edits on members as restrictive for update to authenticated
        using (role='member' and status='active')
        with check (role='member' and status='active' and group_id is null);`);
    await login(admin);
    const active = {...inactive,status:"active"};
    assert.equal((await edit([active],{baptismStatus:"유아세례"})).rows[0].count,1);
    const edited = {...active,baptismStatus:"유아세례"};
    await assert.rejects(edit([edited],{status:"inactive"}),{code:"42501"});
    await assert.rejects(edit([edited],{groupId:group}),{code:"42501"});
    await assert.rejects(edit([edited],{groupId:crypto.randomUUID()}),/bulk_changed/);
  } finally { await db.close(); }
});
