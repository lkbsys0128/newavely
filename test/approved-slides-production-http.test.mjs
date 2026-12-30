import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";

const script = readFileSync(new URL("../docs/approved-slides-production-http.sql", import.meta.url), "utf8");

test("production HTTP provisioning refuses an ordinary executor before touching application or extension state", async () => {
  const db = new PGlite();
  try {
    await assert.rejects(db.exec(script), /NW_HTTP_PROVIDER_OWNER_REQUIRED/);
    const {rows:[row]} = await db.query("select exists(select from pg_extension where extname='http') as installed");
    assert.equal(row.installed, false);
  } finally {
    await db.close();
  }
});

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

test("provisioning is not part of the automatic migration directory and keeps its fail-closed controls", () => {
  assert.match(script,/NW_HTTP_MIGRATION_137_NOT_EXACT/);
  assert.match(script,/NW_HTTP_NOT_FRESH_DISABLED/);
  assert.match(script,/NW_HTTP_EFFECTIVE_ACL_MISMATCH/);
  assert.match(script,/has_function_privilege\('anon',p\.oid,'EXECUTE'\)/);
  assert.match(script,/has_function_privilege\('authenticated',p\.oid,'EXECUTE'\)/);
  assert.match(script,/has_function_privilege\('service_role',p\.oid,'EXECUTE'\)/);
  assert.doesNotMatch(script,/\b(?:update|insert into|delete from)\s+nw_slides_v2\.route\b/i);
  assert.doesNotMatch(script,/\b(?:grant usage|alter default privileges|alter role)\b/i);
});

test("migration 137 requires schema access and both HTTP functions", async () => {
  // Run the operator predicate against inert stubs with a non-superuser.
  const predicate = script.match(/or (not pg_catalog\.has_schema_privilege[\s\S]*?)\n     or exists \(/)?.[1];
  assert.ok(predicate);
  assert.match(script, /d\.objid in \(callback_oid,header_oid\)[\s\S]*?<> 2/);
  const db = new PGlite();
  try {
    await db.exec(`create role callback_operator;
      create schema extensions;
      create type extensions.http_request as (url text);
      create function extensions.http(extensions.http_request) returns int language sql as 'select 1';
      create function extensions.http_header(varchar,varchar) returns int language sql as 'select 1';
      revoke execute on all functions in schema extensions from public;
      grant execute on function extensions.http(extensions.http_request) to callback_operator;`);
    const blocked = async () => (await db.query(`select (${predicate.replaceAll("'postgres'", "'callback_operator'")}) as blocked
      from (select 'extensions.http(extensions.http_request)'::regprocedure::oid as callback_oid,
        'extensions.http_header(varchar,varchar)'::regprocedure::oid as header_oid) f`)).rows[0].blocked;
    assert.equal(await blocked(), true);
    await db.exec("grant usage on schema extensions to callback_operator");
    assert.equal(await blocked(), true);
    await db.exec("grant execute on function extensions.http_header(varchar,varchar) to callback_operator");
    assert.equal(await blocked(), false);
    await db.exec("revoke usage on schema extensions from callback_operator");
    assert.equal(await blocked(), true);
    await db.exec(`grant usage on schema extensions to callback_operator;
      revoke execute on function extensions.http(extensions.http_request) from callback_operator`);
    assert.equal(await blocked(), true);
  } finally {
    await db.close();
  }
});
