import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { actorId, attendanceEventsFixture } from "../../test/helpers/attendance-events-fixture.mjs";

assert.ok(process.argv.includes("--confirm-local"), "Requires --confirm-local; synthetic disposable PostgreSQL only");
const context = "desktop-linux";
const name = `newavely-event-test-${process.pid}`;
const run = promisify(execFile);
const docker = args => execFileSync("docker", ["--context",context,...args], { encoding:"utf8",timeout:30000,stdio:["pipe","pipe","pipe"] });
assert.ok(docker(["context","inspect",context,"--format","{{.Endpoints.docker.Host}}"] ).trim().startsWith("unix://"));
docker(["image","inspect","postgres:17.6"]);
const sql = async text => (await run("docker", ["--context",context,"exec",name,"psql","-X","-U","postgres","-v","ON_ERROR_STOP=1","-At","-c",text], { timeout:30000 })).stdout.trim();
const actor = index => index % 2 ? "set role service_role;" : `set role authenticated; select set_config('test.uid','${actorId}',false);`;
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
const results = [];
const read = path => readFileSync(new URL(`../../${path}`,import.meta.url),"utf8");
function schemaSql(text) {
  return new Promise((resolve,reject)=>{
    const child = spawn("docker",["--context",context,"exec","-i",name,"psql","-X","-U","postgres","-d","schema_check","-v","ON_ERROR_STOP=1","-At"],{stdio:["pipe","pipe","pipe"],timeout:30000});
    let output="", error="";
    child.stdout.on("data",chunk=>{output+=chunk;}); child.stderr.on("data",chunk=>{error+=chunk;});
    child.on("error",reject); child.on("close",code=>code===0?resolve(output.trim()):reject(new Error(error)));
    child.stdin.on("error",reject); child.stdin.end(text);
  });
}
let created = false;
try {
  docker(["run","--detach","--pull=never","--name",name,"--network","none","--memory","512m","--cpus","1","--pids-limit","160",
    "--tmpfs","/var/lib/postgresql/data","-e","POSTGRES_HOST_AUTH_METHOD=trust","postgres:17.6"]);
  created = true;
  let ready = false;
  for (let attempt=0; attempt<60; attempt++) {
    try { ready = docker(["exec",name,"pg_isready","-U","postgres"]).includes("accepting connections"); } catch { /* bounded startup */ }
    if (ready) break; await pause(500);
  }
  assert.ok(ready,"Local PostgreSQL startup timed out");
  await sql(attendanceEventsFixture);
  // Reproduce the application's former separate read and insert requests with
  // an explicit barrier: every caller observes absence before any insert starts.
  const reads = await Promise.all(Array.from({length:10}, () => sql("select count(*) from attendance_events where event_date='2026-12-06'")));
  assert.ok(reads.every(value => value === "0"));
  await Promise.all(reads.map(() => sql("insert into attendance_events(event_date,title) values('2026-12-06','주일 예배'),('2026-12-06','순모임')")));
  assert.equal(await sql("select count(*) from attendance_events"),"20");
  results.push({ before: "ten callers observe absence then insert", rows:20, expected:2 });
  await sql("truncate attendance_events, audit_logs");
  await sql(readFileSync(new URL("../../db/071_atomic_attendance_events.sql",import.meta.url),"utf8"));
  for (const concurrency of [1,5,10,25,50]) {
    await sql("truncate attendance_events, audit_logs");
    const started = performance.now();
    await Promise.all(Array.from({length:concurrency},(_,index) => sql(`begin; set local statement_timeout='10s'; ${actor(index)} select ensure_attendance_events('2026-12-06'); commit;`)));
    const elapsedMs = Math.round(performance.now()-started);
    assert.equal(await sql("select count(*) from attendance_events"),"2");
    assert.equal(await sql("select count(*) from audit_logs"),"2");
    await sql(`${actor(0)} select ensure_attendance_events('2026-12-06');`);
    assert.equal(await sql("select count(*) from audit_logs"),"2");
    results.push({ concurrency, mixedAuthenticatedAndCron:true, events:2, audits:2, elapsedMs });
  }
  await sql("create database schema_check");
  await schemaSql(`create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    grant usage on schema auth to authenticated,service_role;`);
  await schemaSql(read("test/sql/storage-fixture.sql"));
  await schemaSql(read("db/schema.sql"));
  await schemaSql(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
  await schemaSql(`grant select,insert,update,delete on all tables in schema public to authenticated,service_role;
    insert into auth.users(id) values('${actorId}');
    insert into members(id,auth_user_id,name,role,status) values('${actorId}','${actorId}','Synthetic actor','admin','active');
    set role authenticated; select set_config('test.uid','${actorId}',false);
    select ensure_attendance_events('2026-12-06');
    reset role; set role service_role; select ensure_attendance_events('2026-12-13');`);
  assert.equal(await schemaSql("select count(*) from attendance_events"),"4");
  assert.equal(await schemaSql("select count(*) from audit_logs where action='attendance_event.create'"),"4");
  results.push({ fullRepositorySchema:true, events:4, audits:4 });
  console.log(JSON.stringify({ environment:"local PostgreSQL 17.6, synthetic rows, no network or host ports", results },null,2));
} finally {
  if (created) docker(["rm","--force",name]);
}
