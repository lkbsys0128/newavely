import test from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { automatic, connectionEnv, migrateLab, migrationPlan, migrationSql, migrationsFromDisk }
  from "../scripts/role-lab-migrations.mjs";

const files = migrationsFromDisk();
const baseline = files.filter(([name]) => name < "075");
const entry = (sql, version = 75) => [String(version).padStart(3, "0") + "_example.sql", Buffer.from(sql)];
const add = entry("alter table public.members add column test_note text;");
const index = entry("create index test_idx on public.members(test_note);", 76);
const plan = (...extra) => migrationPlan([...baseline, ...extra]);
const approval = item => item.filename + ":" + item.sha256;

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
  } finally { await db.close(); }
});
