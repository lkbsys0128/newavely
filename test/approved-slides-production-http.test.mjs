import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const check = read("docs/approved-slides-production-http.sql");
const migration = read("db/137_approved_slides_gateway_jwt.sql");

// SQL-only fixture. PostgreSQL builds real extension membership, owners and ACLs.
// No networking implementation, catalog edits or substitutions in the checker.
function fixtureBundle(dir) {
  const root = join(dir, "share/postgresql/extension");
  mkdirSync(root, {recursive: true});
  writeFileSync(join(root, "http.control"), "default_version = '1.6'\nrelocatable = true\n");
  const stub = (signature, result) =>
    "create function " + signature + " returns " + result + " language sql as 'select null::" + result + "';";
  writeFileSync(join(root, "http--1.6.sql"), [
    "create domain http_method as text;",
    "create type http_request as (url text);",
    "create type http_response as (status int);",
    "create type http_header as (name varchar, value varchar);",
    stub("http(http_request)", "http_response"),
    stub("http_header(varchar,varchar)", "http_header"),
    ...Array.from({length: 17}, (_, i) => stub("other_" + i + "()", "int"))
  ].join("\n"));
  const bundle = join(dir, "http.tar.gz");
  execFileSync("tar", ["-czf", bundle, "-C", dir, "share/postgresql/extension/http.control",
    "share/postgresql/extension/http--1.6.sql"], {env: {...process.env, COPYFILE_DISABLE: "1"}});
  return pathToFileURL(bundle);
}

test("grant option is not ownership: PUBLIC remains effective after an operator revokes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role provider_owner; create role operator; create role app_anon;
      create schema test_extensions;
      grant usage,create on schema test_extensions to provider_owner;
      grant usage on schema test_extensions to operator,app_anon;
      set role provider_owner;
      create function test_extensions.http_stub() returns integer language sql as 'select 1';
      grant execute on function test_extensions.http_stub() to operator with grant option;
      reset role; set role operator;
      revoke execute on function test_extensions.http_stub() from public,app_anon;
      reset role;`);
    const {rows:[row]} = await db.query("select has_function_privilege('app_anon','test_extensions.http_stub()','EXECUTE') as can_execute");
    assert.equal(row.can_execute, true);
    await db.exec("set role provider_owner; revoke execute on function test_extensions.http_stub() from public,app_anon; reset role;");
    const after = await db.query("select has_function_privilege('app_anon','test_extensions.http_stub()','EXECUTE') as can_execute");
    assert.equal(after.rows[0].can_execute, false);
  } finally {
    await db.close();
  }
});

test("the operator file is a single report with no HTTP calls or administrative statements", () => {
  const sql = check.replace(/--.*$/gm, "").trim();
  assert.match(sql, /^with\b[^;]+;$/i);
  assert.doesNotMatch(sql, /\b(create|alter|drop|grant|revoke|insert|update|delete|merge|execute|call|do|set|lock|copy|into)\b(?!')/i);
  assert.doesNotMatch(sql, /\b(http\w*|deliver|set_config)\s*\(/i);
});

test("Dashboard HTTP audit runs unchanged in read-only mode and requires an isolated, disabled installation", async t => {
  const dir = mkdtempSync(join(tmpdir(), "nw-http-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const db = await PGlite.create({extensions: {http: fixtureBundle(dir)}});
  t.after(() => db.close());
  await db.exec(`
    create role supabase_admin superuser;
    set session authorization supabase_admin;
    alter role postgres rename to bootstrap_admin;
    create role postgres;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role extra;
    create schema extensions;
    grant usage on schema extensions to postgres;
    create schema supabase_migrations authorization postgres;
    create schema nw_slides_v2 authorization postgres;
    grant create on schema public to postgres;
    set role postgres;
    create table supabase_migrations.schema_migrations (name text, statements text[]);
    create table nw_slides_v2.route (enabled boolean);
    create table public.nw_slide_jobs_v2 (id integer);
    reset role;
  `);
  await db.query("insert into supabase_migrations.schema_migrations values ('137_approved_slides_gateway_jwt', array[$1::text])", [migration]);

  async function audit(verdict) {
    await db.exec("begin read only; set local role postgres");
    try {
      const {rows} = await db.query(check);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].verdict, verdict, JSON.stringify(rows[0]));
      return rows[0];
    } finally {
      await db.exec("rollback");
    }
  }

  await audit("NOT_INSTALLED");
  await db.exec("create extension http with schema extensions");
  const open = await audit("BLOCKED_EXECUTE");
  assert.equal(open.function_count, 19);
  assert.equal(open.public_execute, 19);
  assert.equal(open.anon_execute, 19);
  await db.exec("revoke execute on all functions in schema extensions from public");
  await audit("BLOCKED_OPERATOR");
  await db.exec("grant execute on function extensions.http(extensions.http_request) to postgres");
  await audit("BLOCKED_OPERATOR");
  await db.exec("grant execute on function extensions.http_header(varchar,varchar) to postgres");
  await audit("VERIFIED_DISABLED");

  async function challenge(change, verdict) {
    await db.exec("begin");
    try {
      await db.exec(change);
      await db.exec("set local role postgres");
      const {rows: [row]} = await db.query(check);
      assert.equal(row.verdict, verdict, change + " " + JSON.stringify(row));
      return row;
    } finally {
      await db.exec("rollback");
    }
  }

  for (const [role, column] of [["public","public"], ["anon","anon"], ["authenticated","authenticated"],
    ["service_role","service"], ["extra","other"]]) {
    const row = await challenge("grant execute on function extensions.other_16() to " + role, "BLOCKED_EXECUTE");
    assert.equal(row[column + "_execute"], 1);
  }
  const indirect = await challenge("grant execute on function extensions.other_1() to extra; grant extra to anon", "BLOCKED_EXECUTE");
  assert.equal(indirect.anon_execute, 1);
  await challenge("revoke usage on schema extensions from postgres", "BLOCKED_OPERATOR");
  await challenge("revoke execute on function extensions.http(extensions.http_request) from postgres", "BLOCKED_OPERATOR");
  await challenge("create function extensions.http_header(text,text) returns text language sql as 'select null::text'", "BLOCKED_EXTENSION");
  await challenge("alter function extensions.other_1() owner to postgres", "BLOCKED_EXTENSION");
  await challenge("alter extension http drop function extensions.other_0()", "BLOCKED_EXTENSION");
  await challenge("alter function extensions.http_header(varchar,varchar) rename to wrong_header", "BLOCKED_EXTENSION");
  await challenge("alter extension http set schema public", "BLOCKED_EXTENSION");
  await challenge("create schema role_lab_sync; grant usage on schema role_lab_sync to postgres; create table role_lab_sync.applied(i int)", "BLOCKED_TARGET");
  await challenge("alter table nw_slides_v2.route enable row level security; alter table nw_slides_v2.route force row level security", "BLOCKED_TARGET");
  await challenge("delete from supabase_migrations.schema_migrations", "BLOCKED_MIGRATION");
  await challenge("update supabase_migrations.schema_migrations set statements = array['different']", "BLOCKED_MIGRATION");
  await challenge("insert into supabase_migrations.schema_migrations select * from supabase_migrations.schema_migrations", "BLOCKED_MIGRATION");
  await challenge("insert into nw_slides_v2.route values (false)", "BLOCKED_NONEMPTY");
  await challenge("insert into nw_slides_v2.route values (true)", "BLOCKED_NONEMPTY");
  await challenge("insert into public.nw_slide_jobs_v2 values (1)", "BLOCKED_NONEMPTY");
  await audit("VERIFIED_DISABLED");
});
