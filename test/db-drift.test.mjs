import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dbEnvironment,compare } from "../scripts/db-drift.mjs";

const read = name => readFileSync(new URL("../"+name,import.meta.url),"utf8");

test("drift exceptions pin both versions, including missing or converged objects", () => {
  const exceptions = JSON.parse(read("scripts/db-drift-exceptions.json"));
  const snapshots = [0,1].map(i => ({
    unsafe_tables:0,auto_grants:0,
    objects:{"relation:public.members":"same","bucket:bulletin-assets":"same",
      ...Object.fromEntries(Object.entries(exceptions).filter(([,v])=>v[i]).map(([k,v])=>[k,v[i]]))}
  }));
  const run = () => compare(snapshots[0],snapshots[1],exceptions);
  assert.deepEqual(run(),[]);
  const key = "policy:public.members.lab_member_edits";
  snapshots[0].objects[key] = snapshots[1].objects[key];
  snapshots[1].objects["routine ACL:public.new()"]="unexpected";
  snapshots[0].auto_grants = 1;
  snapshots[1].unsafe_tables = 1;
  assert.deepEqual(run().sort(),["production unsafe privileges","lab unsafe privileges",key,"routine ACL:public.new()"].sort());
});

test("trusted main-only comparison separates credentials, uses TLS, no application rows or writes", () => {
  const uri = "postgresql://postgres.pyunaujrwxyymjdqcjtx:fixture@aws-0-us-west-2.pooler.supabase.com:5432/postgres?sslmode=require";
  assert.throws(()=>dbEnvironment("lab",uri));
  assert.throws(()=>dbEnvironment("production",uri.replace("pyunaujrwxyymjdqcjtx","xghrctxjtjnnhnpqvzav")));
  assert.throws(()=>dbEnvironment("production",uri.replace("supabase.com","supabase.com.example.org")));
  assert.equal(dbEnvironment("production",uri).PGSSLMODE,"verify-full");
  const workflow = read(".github/workflows/db-drift.yml");
  assert.match(workflow,/github.ref == 'refs\/heads\/main'/);
  assert.match(workflow,/on:\s+workflow_dispatch:/);
  assert.match(workflow,/github.event_name == 'workflow_dispatch'/);
  assert.doesNotMatch(workflow,/workflow_run:|schedule:|push:/);
  assert.doesNotMatch(workflow,/pull_request|write-all|contents: write|upload-artifact/);
  for (const step of workflow.split("      - ")) assert.ok((step.match(/secrets\./g)??[]).length <= 1);
  assert.match(read("scripts/db-drift.mjs"),/begin read only;/);
  assert.doesNotMatch(read("scripts/db-drift.sql"),/\b(?:from|join)\s+(?:public|app_private)\.|\b(?:insert|update|delete|alter|drop)\s/i);
});
