import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const ids = (...numbers) => numbers.map(n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0"));
const [member, other, staff, admin, owner, secondOwner, pending, relinked] = ids(1, 2, 3, 4, 5, 6, 7, 8);
const sql = readFileSync(new URL("../db/102_account_withdrawal_requests.sql", import.meta.url), "utf8");
const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema app_private;
    revoke all on schema app_private from public;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table members(
      id uuid primary key, auth_user_id uuid unique references auth.users(id),
      name text not null, role text not null, status text not null, updated_at timestamptz default now()
    );
    create table attendance_records(member_id uuid references members(id), status text);
    create table deleted_auth_users(auth_user_id uuid primary key);
    create table audit_logs(actor uuid, action text, target_id uuid, after_data jsonb, metadata jsonb);
    create function record_audit_log(text, text, uuid, jsonb, jsonb, jsonb) returns uuid
      language plpgsql security definer set search_path = '' as $$
    begin
      if current_setting('test.fail_audit',true) = 'yes' then raise exception 'synthetic_audit_failure'; end if;
      insert into public.audit_logs values(auth.uid(),$1,$3,$5,$6);
      return $3;
    end $$;
  `);
  for (const [id, role, status] of [
    [member, "member", "active"], [other, "member", "care"], [staff, "staff", "active"],
    [admin, "admin", "active"], [owner, "owner", "active"], [secondOwner, "owner", "care"],
    [pending, "member", "new"], [relinked, "member", "active"],
  ]) {
    await db.query("insert into auth.users values ($1)", [id]);
    await db.query("insert into members(id,auth_user_id,name,role,status) values ($1,$1,$2,$3,$4)", [id, role, role, status]);
  }
  await db.query("insert into attendance_records values($1,'present')", [member]);
  await db.exec(sql);

  async function as(account, operation, requestId = null) {
    await db.exec("set role authenticated");
    await db.query("select set_config('test.uid',$1,false)", [account]);
    try {
      const { rows } = await db.query("select public.account_withdrawal($1,$2) as result", [operation, requestId]);
      return rows[0].result;
    } finally {
      await db.exec("reset role");
    }
  }

  return { db, as };
}

test("only the member can request or cancel, and retries and stale decisions preserve state", async () => {
  assert.ok(schema.includes(sql.trimEnd()));
  const { db, as } = await setup();
  try {
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.account_withdrawal('mine')"), /permission denied/);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.query("select * from app_private.account_withdrawal_requests"), /permission denied/);
    await db.exec("reset role");

    await assert.rejects(as(pending, "request"), /access_denied/);
    await assert.rejects(as(member, "request", other), /invalid_operation/);
    await as(member, "request");
    const request = await as(member, "mine");
    await as(member, "request");
    assert.deepEqual(await as(member, "mine"), request);
    assert.equal((await db.query("select * from audit_logs")).rows.length, 1);
    assert.equal(await as(other, "mine"), null);
    await assert.rejects(as(other, "cancel", request.id), /stale_request/);
    await assert.rejects(as(staff, "queue"), /access_denied/);
    await assert.rejects(as(staff, "approve", request.id), /access_denied/);
    assert.deepEqual((await as(admin, "queue")).map(item => item.id), [request.id]);
    assert.deepEqual(Object.keys((await as(admin, "queue"))[0]).sort(), ["created_at", "id", "name"]);

    await as(member, "cancel", request.id);
    assert.equal((await as(member, "mine")).status, "cancelled");
    await assert.rejects(as(admin, "approve", request.id), /stale_request/);
    await as(member, "request");
    const next = await as(member, "mine");
    assert.notEqual(next.id, request.id);
    await as(admin, "decline", next.id);
    assert.equal((await as(member, "mine")).status, "declined");
    assert.equal((await db.query("select status from members where id=$1", [member])).rows[0].status, "active");
  } finally {
    await db.close();
  }
});

test("approval atomically closes member access, preserves records, and requires a higher reviewer for privileged accounts", async () => {
  const { db, as } = await setup();
  try {
    await as(owner, "request");
    await as(admin, "request");
    const ownerRequest = await as(owner, "mine");
    const adminRequest = await as(admin, "mine");
    assert.deepEqual(await as(admin, "queue"), []);
    await assert.rejects(as(admin, "approve", ownerRequest.id), /access_denied/);
    await assert.rejects(as(admin, "approve", adminRequest.id), /access_denied/);
    await assert.rejects(as(owner, "approve", ownerRequest.id), /access_denied/);
    await as(secondOwner, "approve", ownerRequest.id);
    await assert.rejects(as(owner, "mine"), /access_denied/);
    assert.deepEqual((await as(secondOwner, "queue")).map(item => item.id), [adminRequest.id]);

    await as(member, "request");
    const request = await as(member, "mine");
    await db.exec("select set_config('test.fail_audit','yes',false)");
    await assert.rejects(as(admin, "approve", request.id), /synthetic_audit_failure/);
    assert.equal((await as(member, "mine")).status, "pending");
    await db.exec("select set_config('test.fail_audit','no',false)");
    await as(admin, "approve", request.id);
    assert.deepEqual((await db.query("select auth_user_id, status from members where id=$1", [member])).rows, [
      { auth_user_id: member, status: "inactive" },
    ]);
    assert.deepEqual((await db.query("select * from attendance_records")).rows, [{ member_id: member, status: "present" }]);
    await assert.rejects(as(member, "request"), /access_denied/);
    await assert.rejects(as(admin, "approve", request.id), /stale_request/);
    const audit = (await db.query("select * from audit_logs where target_id=$1 and action='member.withdrawal.approve'", [member])).rows;
    assert.deepEqual(audit, [{
      actor: admin, action: "member.withdrawal.approve", target_id: member,
      after_data: { request_status: "approved", member_status: "inactive" },
      metadata: { request_id: request.id },
    }]);
  } finally {
    await db.close();
  }
});

test("a request does not follow a changed account link", async () => {
  const { db, as } = await setup();
  try {
    await as(member, "request");
    const request = await as(member, "mine");
    await db.query("update members set auth_user_id=null where id=$1", [relinked]);
    await db.query("update members set auth_user_id=$1 where id=$2", [relinked, member]);
    assert.deepEqual(await as(admin, "queue"), []);
    assert.equal(await as(relinked, "mine"), null);
    await assert.rejects(as(admin, "approve", request.id), /stale_request/);
    await as(relinked, "request");
    const replacement = await as(relinked, "mine");
    assert.notEqual(replacement.id, request.id);
    assert.equal(replacement.status, "pending");
  } finally {
    await db.close();
  }
});

test("member and reviewer views expose only their own withdrawal actions", () => {
  const read = appModuleLoader({ mocks: {
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "@/app/profile/withdrawal-actions": { submitAccountWithdrawal() {} },
  } });
  const { AccountWithdrawalPanel, WithdrawalReviewQueue } = read("src/components/account-withdrawal.tsx");
  const created_at = "2026-12-25T20:00:00Z";
  for (const [request, operation] of [[null, "request"], [{ id: member, status: "pending", created_at }, "cancel"]]) {
    const $ = load(renderToStaticMarkup(createElement(AccountWithdrawalPanel, { request, unavailable: false })));
    assert.equal($('input[name="operation"]').val(), operation);
    assert.equal($('button[value="approve"]').length, 0);
    assert.equal($('a[href="/privacy"]').length, 1);
  }
  const reviewer = load(renderToStaticMarkup(createElement(WithdrawalReviewQueue, {
    requests: [{ id: member, name: "Fixture member", created_at }], unavailable: false,
  })));
  assert.equal(reviewer('button[value="approve"]').length, 1);
  assert.equal(reviewer('button[value="decline"]').length, 1);
  assert.equal(reviewer('input[name="requestId"]').val(), member);
});
