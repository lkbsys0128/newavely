import test from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { connectionEnv, migrateLab, migrationPlan, migrationSql, migrationsFromDisk }
  from "../scripts/role-lab-migrations.mjs";
import { automatic, automaticKeys, preflight, validateMigrationChanges } from "../scripts/role-lab-review.mjs";

import { migrationGuard } from "../scripts/migration-guard.mjs";

const files = migrationsFromDisk();
const baseline = files.filter(([name]) => name < "075");
const entry = (sql, version = 75) => [String(version).padStart(3, "0") + "_example.sql", Buffer.from(sql)];
const add = entry("alter table public.members add column test_note text;");
const index = entry("create index test_idx on public.members(test_note);", 76);
const approval = item => item.filename + ":" + item.sha256;
const plan = (...extra) => migrationPlan([...baseline, ...extra], automaticKeys([...baseline, ...extra]));
const avatars = files.find(([name]) => name === "095_newave_avatar_presets.sql")[1].toString();

test("only the exact test pooler is accepted; no URI options or credential diagnostics", () => {
  const valid = "postgresql://postgres.xghrctxjtjnnhnpqvzav:dummy%40pw@aws-1-us-east-2.pooler.supabase.com:5432/postgres";
  const env = connectionEnv(valid);
  assert.equal(env.PGPASSWORD, "dummy@pw");
  assert.equal(env.PGSSLMODE, "verify-full");
  const ca = new X509Certificate(readFileSync(env.PGSSLROOTCERT));
  assert.ok(ca.ca);
  assert.match(ca.subject, /CN=Supabase Root 2021 CA/);
  assert.ok(ca.verify(ca.publicKey));
  const workflow = readFileSync(new URL("../.github/workflows/sync-role-lab.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("/scripts/supabase-prod-ca-2021.crt"));
  assert.equal(env.GH_TOKEN, undefined);
  for (const invalid of [undefined, "dummy", valid.replace("5432","6543"), valid + "?host=other",
    valid.replace("xghrctxjtjnnhnpqvzav","pyunaujrwxyymjdqcjtx"), valid.replace(".com:",".com.invalid:"),
    valid.replace("dummy%40pw",""), valid.replace("postgres.","admin.")]) {
    assert.throws(() => connectionEnv(invalid), error => !error.message.includes("dummy") && /ROLE_LAB_DB_URL/.test(error.message));
  }
});

test("missing lab secret never falls back to production or sends a pending change", () => {
  const env = { SUPABASE_DB_URL: "unused", GH_TOKEN: "private" };
  const offline = () => assert.fail("unexpected database call");
  migrateLab(baseline,env,offline);
  assert.throws(() => migrateLab([...baseline,add],env,offline), /ROLE_LAB_DB_URL/);
  env.ROLE_LAB_DB_URL = "postgresql://postgres.xghrctxjtjnnhnpqvzav:dummy@aws-1-us-east-2.pooler.supabase.com:5432/postgres";
  env.ROLE_LAB_AUTO_APPROVALS = automaticKeys([...baseline, add]);
  assert.throws(() => migrateLab([...baseline,add],env,(cmd,args,options) => {
    assert.equal(cmd,"psql");
    assert.ok(args.includes("ON_ERROR_STOP=1"));
    assert.equal(options.env.GH_TOKEN,undefined);
    assert.equal(options.env.SUPABASE_DB_URL,undefined);
    assert.ok(!JSON.stringify(args).includes("dummy"));
    assert.equal(options.input,migrationSql(plan(add)));
    return { status: 3, stderr: "dummy: LAB_SQL_FAILED 075_example.sql 42703 private" };
  }), { message: "LAB_SQL_FAILED 075_example.sql 42703" });
});

test("the repository is append-only after 074; schema.sql is not executable", () => {
  assert.ok(migrationPlan(files).length >= 1);
  assert.equal(migrationPlan([...baseline, ["schema.sql",Buffer.from("drop table members;")]]).length,1);
  assert.throws(() => migrationPlan(baseline.slice(1)), /baseline/);
  assert.throws(() => plan(index), /missing/);
  assert.throws(() => plan(add, add), /Duplicate/);
  assert.throws(() => plan(["075.sql",Buffer.from("")]), /Unexpected/);
  assert.ok(plan(add,index).every(item => !item.sql || item.approved));
});

test("automatic changes use a closed grammar; approval binds the filename and bytes", () => {
  assert.ok(automatic("-- test\nALTER TABLE public.members ADD COLUMN IF NOT EXISTS extra boolean default true;"));
  for (const sql of ["drop table members", "commit;", "do $$begin null; end$$;",
    "alter table public.members disable row level security", "grant select on public.members to anon",
    "create index test on public.members(lower(name))", "alter table auth.users add column x text",
    "alter table public.members add column note text; delete from public.members;",
    "\\connect postgres", "alter table public.members add column x text default current_user"]) {
    assert.equal(automatic(sql),false);
  }
  const change = entry("comment on table public.members is 'lab';");
  const key = approval(plan(change)[1]);
  assert.ok(migrationPlan([...baseline,change], key)[1].approved);
  assert.ok(!migrationPlan([...baseline,entry("drop table public.members;")], key)[1].approved);
  assert.ok(!migrationPlan([...baseline,["075_renamed.sql",change[1]]], key)[1].approved);
});

const table = "create table public.archive(id uuid primary key, note text not null);";
const rls = "alter table public.archive enable row level security;";
const helper = "create or replace function app_private.is_note(x text) returns boolean language sql immutable as $$select x = 'ok;yes'$$;";
const revoke = "revoke all on function app_private.is_note(text) from public, anon, authenticated;";

test("ordinary schema additions and private helpers run only as complete safe files", () => {
  for (const sql of [avatars, table + rls, helper + revoke,
    "alter table public.members add column note text, add column archived boolean default false;",
    "create index if not exists recent on public.members(status, id desc);",
    helper.replace("language sql", "language plpgsql").replace("select x = 'ok;yes'", "begin return x is not null; end;") + revoke]) {
    assert.equal(automatic(sql),true);
  }
  for (const sql of [table, table + rls.replace("archive","members"), table + rls + "drop table public.archive;",
    "create table public.archive as select * from public.members;" + rls,
    "alter table public.members add column note text default dangerous();",
    "alter table public.members add column note text, drop column status;",
    "create index z on public.members(id) where dangerous();",
    "alter table role_lab_sync.applied add column extra text;",
    "alter table public.members drop policy x;", "truncate table public.members;",
    "update public.members set role='owner';", "create policy expose on public.members using (true);",
    helper, helper + revoke.replace("(text)", "(uuid)"), revoke + helper,
    helper.replace("immutable","security definer") + revoke,
    helper.replace("immutable","security /* nested */ definer") + revoke,
    helper.replace("is_note", "role_lab_read_identity") + revoke.replace("is_note", "role_lab_read_identity"),
    helper.replace("select x = 'ok;yes'", "delete from public.members returning true") + revoke,
    helper.replace("language sql","language plpgsql").replace("select x = 'ok;yes'", "begin execute x; end;") + revoke,
    avatars + "grant execute on function app_private.is_member_avatar_preset(text) to anon;",
    avatars + "/* comment ; */ delete from public.members;", "/* unclosed"]) assert.equal(automatic(sql),false,sql);
});

test("PR reports all review keys, rejects history edits and rejects stale approvals", () => {
  const risky = entry("delete from public.members;",76);
  const extra = entry("drop table public.members;",77);
  const entries = [...baseline,add,risky,extra];
  const changes = [add,risky,extra].map(([name]) => ["A",name]);
  const raw = migrationPlan(entries);
  assert.equal(raw[1].approved,false);
  const keys = raw.slice(2).map(approval);
  assert.deepEqual(preflight(raw,changes),keys);
  assert.deepEqual(preflight(migrationPlan(entries,keys.join(" ")),changes),[]);
  assert.throws(() => preflight(raw,[["M",add[0]]]),/history/);
  assert.throws(() => preflight(raw,[["D",add[0]]]),/history/);
  assert.throws(() => preflight(raw,[["M","schema.sql"]]),/numbered migration/);
  assert.deepEqual(preflight(raw,[["M","schema.sql"],changes[0]]),[]);
  const changed = migrationPlan([...baseline,entry("delete from public.members;")],automaticKeys([...baseline,add]));
  assert.equal(changed[1].approved,false);
  assert.equal(preflight(changed,[changes[0]]).length,1);
});

test("production validation keeps migration integrity without lab-specific approval", () => {
  const history = files.filter(([name]) => name !== "schema.sql" && name < "149");
  const filename = "149_production_review_example.sql";
  const guard = migrationGuard(filename);
  const changes = [["A", filename], ["M", "schema.sql"]];
  const makePlan = sql => migrationPlan([...history, [filename, Buffer.from(sql)]]);
  const sql = guard + "revoke select on public.members from anon;";
  assert.equal(validateMigrationChanges(makePlan(sql), changes).length, 1);
  assert.equal(preflight(makePlan(sql), changes).length, 1);
  assert.throws(() => validateMigrationChanges(makePlan("select 1;"), changes), /guard/);
  assert.throws(() => validateMigrationChanges(makePlan(guard + "begin; select 1; commit;"), changes), /transaction control/);
  assert.throws(() => validateMigrationChanges(makePlan(sql), [["M", filename]]), /history/);
  assert.throws(() => validateMigrationChanges(makePlan(sql), [["M", "schema.sql"]]), /numbered migration/);
});

test("isolated SQL: preflight, atomic rollback, exact approvals, retries and history drift", {timeout:120000}, async () => {
  const db = new PGlite();
  const setup = readFileSync(new URL("../scripts/role-lab-ledger.sql",import.meta.url),"utf8");
  const run = items => db.exec(migrationSql(items));
  const count = async () => (await db.query("select count(*)::int as n from role_lab_sync.applied")).rows[0].n;
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table public.members(id int,auth_user_id int,role text,status text,group_id int,custom_fields jsonb);
      insert into public.members values (1,1,'member','active',1,'{"role_lab":true}');
      create table public.individual_permissions(id int); create table public.permission_requests(id int);
      create table public.attendance_records(id int); create table public.new_family_applicants(id int);
      alter table public.members enable row level security;
      alter table public.attendance_records enable row level security;
      alter table public.new_family_applicants enable row level security;
      create policy lab_member_edits on public.members as restrictive using(false);
      create policy lab_attendance_insert on public.attendance_records as restrictive using(false);
      create policy lab_attendance_update on public.attendance_records as restrictive using(false);
      create policy lab_family_view on public.new_family_applicants as restrictive using(false);`);
    await assert.rejects(db.exec(setup), /Not a provisioned role lab/);
    await db.exec(`create function public.role_lab_read_identity(uuid) returns int language sql as 'select 1';
      revoke execute on function public.role_lab_read_identity(uuid) from public;
      grant execute on function public.role_lab_read_identity(uuid) to service_role;`);
    await assert.rejects(run(plan(add)), /role_lab_sync/);
    await db.exec(setup);
    await run(plan());
    const requiresReview = entry("comment on table public.members is 'ok';",76);
    await assert.rejects(run(plan(add,requiresReview)),/LAB_REVIEW_REQUIRED/);
    await assert.rejects(run(plan(add,entry("create index test_bad on public.members(missing);",76))),/LAB_SQL_FAILED/);
    for (const sql of ["drop policy lab_member_edits on public.members;", "update public.members set role='owner';",
      "alter table public.members disable row level security;"]) {
      const change = entry(sql);
      await assert.rejects(run(migrationPlan([...baseline,change],approval(plan(change)[1]))),/LAB_GUARD_FAILED/);
    }
    assert.equal(await count(),1);
    await run(plan(add,index));
    await run(plan(add,index));
    assert.equal(await count(),3);
    await assert.rejects(run(plan(add)),/LAB_HISTORY_MISMATCH/);
    await assert.rejects(run(plan(entry("alter table public.members add column different text;"),index)),/LAB_HISTORY_MISMATCH/);
    const note = entry("comment on table public.members is 'ok';",77);
    await run(migrationPlan([...baseline,add,index,note],approval(plan(add,index,note)[3])));
    await run(plan(add,index,note));
    assert.equal(await count(),4);
    await db.exec("create schema app_private;");
    const batch = [add,index,note,entry(table + rls,78),entry(helper + revoke,79),entry(avatars,80)];
    await assert.rejects(run(plan(...batch,entry("truncate public.members;",81))),/LAB_REVIEW_REQUIRED/);
    assert.equal(await count(),4);
    const next = plan(...batch);
    await run(next);
    await run(next);
    assert.equal(await count(),7);
    assert.equal((await db.query("select app_private.is_member_avatar_preset('newave-vocal') as ok")).rows[0].ok,true);
    assert.equal((await db.query("select app_private.is_note('ok;yes') as ok")).rows[0].ok,true);
    assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.archive'::regclass")).rows[0].relrowsecurity,true);
  } finally { await db.close(); }
});
