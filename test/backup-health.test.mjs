import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { assessBackupHealth, latestSuccessfulBackup } from "../scripts/audit/check-backup-health.mjs";

const now = Date.parse("2026-12-08T12:00:00Z");
const run = { databaseId:7,status:"completed",conclusion:"success",event:"schedule",createdAt:"2026-12-07T11:00:00Z" };
const fixture = () => ({ now,runs:[{...run}],artifacts:[{
  workflow_run:{id:7},name:"newavely-db-backup-2026-12-07T11-00-00Z-encrypted",
  expired:false,expires_at:"2027-01-06T11:00:00Z",size_in_bytes:100,
}],jobs:[{name:"Weekly encrypted Supabase backup",conclusion:"success",steps:[
  "Create database dumps","Encrypt backup archive","Upload encrypted backup artifact",
  "Verify downloaded backup and rehearse restore",
].map(name=>({name,conclusion:"success"}))}] });

test("backup metadata check never claims full Supabase recovery", () => {
  const report = assessBackupHealth(fixture());
  assert.equal(report.status,"ok");
  assert.equal(report.restoreVerified,true);
  assert.equal(report.fullSupabaseRecoveryVerified,false);
  assert.equal(report.retainedArtifacts,1);
});
test("scheduled success without restore is attention, not a failed backup", () => {
  const input=fixture(); input.jobs[0].steps.at(-1).conclusion="skipped";
  const report=assessBackupHealth(input);
  assert.equal(report.status,"attention");
  assert.deepEqual(report.reasons,["restore_not_verified_for_latest_backup"]);
});
test("missing, stale or future backup timestamps are blocked", () => {
  assert.equal(assessBackupHealth({...fixture(),runs:[]}).status,"blocked");
  for (const createdAt of ["invalid","2026-11-01T00:00:00Z","2027-01-01T00:00:00Z"]) {
    const input=fixture(); input.runs[0].createdAt=createdAt;
    assert.equal(assessBackupHealth(input).status,"blocked");
  }
});
test("retention requires correct run, encrypted artifact, positive size and future expiry", () => {
  for (const change of [{workflow_run:{id:8}},{expired:true},{expires_at:"2026-12-01T00:00:00Z"},
    {expires_at:"invalid"},{size_in_bytes:0},{name:"plaintext.dump"}]) {
    const input=fixture(); Object.assign(input.artifacts[0],change);
    assert.equal(assessBackupHealth(input).status,"blocked");
  }
});
test("missing or failed backup steps cannot be called healthy", () => {
  for (const index of [0,1,2]) {
    const input=fixture(); input.jobs[0].steps[index].conclusion="failure";
    assert.equal(assessBackupHealth(input).status,"blocked");
  }
  assert.equal(assessBackupHealth({...fixture(),jobs:[]}).status,"blocked");
});
test("newer failure and pending run retain last backup but raise attention", () => {
  for (const [status,conclusion,reason] of [["completed","failure","newer_backup_failed"],["in_progress","","newer_backup_in_progress"]]) {
    const input=fixture(); input.runs.unshift({...run,databaseId:8,status,conclusion,createdAt:"2026-12-08T11:00:00Z"});
    const report=assessBackupHealth(input);
    assert.equal(report.status,"attention"); assert.ok(report.reasons.includes(reason));
    assert.equal(report.runId,7);
  }
});
test("near expiry warns and run sorting does not mutate input", () => {
  const input=fixture(); input.artifacts[0].expires_at="2026-12-09T00:00:00Z";
  assert.equal(assessBackupHealth(input).status,"attention");
  const runs=[{...run,databaseId:6,createdAt:"2026-12-01T00:00:00Z"},run];
  assert.equal(latestSuccessfulBackup(runs).databaseId,7); assert.equal(runs[0].databaseId,6);
});
test("CLI only reads metadata and rejects malformed inputs", () => {
  assert.throws(()=>assessBackupHealth({runs:null,artifacts:[],jobs:[],now}));
  const source=readFileSync(new URL("../scripts/audit/check-backup-health.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(source,/"workflow","run"|"run","(?:rerun|download)"|--method|BACKUP_GPG_PASSPHRASE|SUPABASE_DB_URL/);
});

test("an operator record verifies only the matching retained archive", () => {
  const input = fixture();
  input.jobs[0].steps.at(-1).conclusion = "skipped";
  const digest = "sha256:" + "a".repeat(64);
  Object.assign(input.artifacts[0], { id: 22, digest });
  const restoreEvidence = {
    scope: "postgresql-dump", runId: 7, artifactId: 22, digest, verifiedAt: "2026-12-08T11:00:00Z",
  };
  const report = assessBackupHealth({ ...input, restoreEvidence });
  assert.equal(report.status, "ok");
  assert.equal(report.restoreVerificationSource, "operator-record");
  assert.equal(report.fullSupabaseRecoveryVerified, false);

  for (const mismatch of [
    { runId: 8 }, { artifactId: 23 }, { digest: "sha256:" + "b".repeat(64) },
    { scope: "supabase-recovery" }, { verifiedAt: "2026-12-06T11:00:00Z" },
    { verifiedAt: "2026-12-09T11:00:00Z" },
  ]) {
    const unmatched = assessBackupHealth({ ...input, restoreEvidence: { ...restoreEvidence, ...mismatch } });
    assert.equal(unmatched.status, "attention");
    assert.equal(unmatched.restoreVerified, false);
  }
  input.artifacts[0].expired = true;
  const expired = assessBackupHealth({ ...input, restoreEvidence });
  assert.equal(expired.status, "blocked");
  assert.equal(expired.restoreVerified, false);
});
