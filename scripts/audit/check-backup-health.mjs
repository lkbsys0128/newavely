import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const DAY = 86400000;
const REPOSITORY = "lkbsys0128/newavely";
const RESTORE_STEP = "Verify downloaded backup and rehearse restore";
const REQUIRED_STEPS = ["Create database dumps", "Encrypt backup archive", "Upload encrypted backup artifact"];
const timestamp = value => typeof value === "string" && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;

export function latestSuccessfulBackup(runs) {
  return runs.filter(run => run.event === "schedule" || run.event === "workflow_dispatch")
    .filter(run => run.status === "completed" && run.conclusion === "success" && timestamp(run.createdAt) !== null)
    .sort((a,b) => timestamp(b.createdAt) - timestamp(a.createdAt))[0] ?? null;
}

function isRestoreEvidence(evidence) {
  return evidence?.scope === "postgresql-dump" &&
    Number.isSafeInteger(evidence.runId) && evidence.runId > 0 &&
    Number.isSafeInteger(evidence.artifactId) && evidence.artifactId > 0 &&
    typeof evidence.digest === "string" && /^sha256:[a-f0-9]{64}$/.test(evidence.digest) &&
    timestamp(evidence.verifiedAt) !== null;
}

export function assessBackupHealth({ runs, artifacts, jobs, restoreEvidence, now = Date.now() }) {
  if (!Array.isArray(runs) || !Array.isArray(artifacts) || !Array.isArray(jobs) || !Number.isFinite(now)) {
    throw new Error("Invalid backup metadata");
  }
  const run = latestSuccessfulBackup(runs);
  if (!run) return { status:"blocked", reasons:["no_successful_backup"], restoreVerified:false };
  const reasons = [];
  const age = now - timestamp(run.createdAt);
  if (age < 0) reasons.push("backup_timestamp_in_future");
  else if (age > 8 * DAY) reasons.push("backup_older_than_8_days");
  const matching = artifacts.filter(artifact =>
    artifact.workflow_run?.id === run.databaseId &&
    /^newavely-db-backup-[0-9TZ-]+-encrypted$/.test(artifact.name) &&
    artifact.expired === false && Number.isFinite(artifact.size_in_bytes) && artifact.size_in_bytes > 0 &&
    timestamp(artifact.expires_at) !== null && timestamp(artifact.expires_at) > now);
  if (!matching.length) reasons.push("no_retained_encrypted_artifact");
  const job = jobs.find(item => item.name === "Weekly encrypted Supabase backup");
  const steps = job?.steps ?? [];
  if (job?.conclusion !== "success" || !REQUIRED_STEPS.every(name =>
    steps.some(step => step.name === name && step.conclusion === "success"))) {
    reasons.push("backup_steps_unverified");
  }
  const blocked = reasons.length > 0;
  const newest = [...runs].filter(item => timestamp(item.createdAt) !== null)
    .sort((a,b) => timestamp(b.createdAt) - timestamp(a.createdAt))[0];
  if (newest && newest.databaseId !== run.databaseId && newest.conclusion !== "success") {
    reasons.push(newest.status === "completed" ? "newer_backup_failed" : "newer_backup_in_progress");
  }
  if (matching.some(artifact => timestamp(artifact.expires_at) - now < 2 * DAY)) reasons.push("artifact_expires_within_2_days");
  const recordedRestore = isRestoreEvidence(restoreEvidence) &&
    restoreEvidence.runId === run.databaseId &&
    timestamp(restoreEvidence.verifiedAt) >= timestamp(run.createdAt) &&
    timestamp(restoreEvidence.verifiedAt) <= now &&
    matching.some(artifact => artifact.id === restoreEvidence.artifactId &&
      artifact.digest === restoreEvidence.digest);
  const workflowRestore = matching.length > 0 &&
    steps.some(step => step.name === RESTORE_STEP && step.conclusion === "success");
  const restoreVerified = workflowRestore || recordedRestore;
  if (!restoreVerified) reasons.push("restore_not_verified_for_latest_backup");
  return {
    status: blocked ? "blocked" : reasons.length ? "attention" : "ok",
    reasons, runId:run.databaseId, createdAt:run.createdAt,
    ageHours:Math.round(age / 3600000 * 10) / 10,
    retainedArtifacts:matching.length, restoreVerified,
    restoreVerificationSource: workflowRestore ? "backup-workflow" : recordedRestore ? "operator-record" : null,
    // Metadata success is not proof of complete Auth/Storage recovery.
    fullSupabaseRecoveryVerified:false,
  };
}

function gh(args) {
  try {
    return JSON.parse(execFileSync("gh", args, { encoding:"utf8", timeout:30000,
      maxBuffer:1024 * 1024, stdio:["ignore","pipe","pipe"] }));
  } catch {
    throw new Error("GitHub backup metadata unavailable; authenticate gh and retry. No backup was started.");
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--restore-evidence")) {
    throw new Error("Usage: check-backup-health.mjs [--restore-evidence <file.json>]");
  }
  const evidencePath = args[1] ?? new URL("./backup-restore-evidence.json", import.meta.url);
  let restoreEvidence;
  try {
    restoreEvidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  } catch {
    throw new Error("Could not read restore evidence");
  }
  if (!isRestoreEvidence(restoreEvidence)) throw new Error("Invalid restore evidence");
  const runs = gh(["run","list","--repo",REPOSITORY,"--workflow","Database Backup","--branch","main","--limit","20",
    "--json","databaseId,conclusion,status,createdAt,event"]);
  const run = latestSuccessfulBackup(runs);
  const artifacts = run ? gh(["api",`repos/${REPOSITORY}/actions/runs/${run.databaseId}/artifacts`]).artifacts : [];
  const jobs = run ? gh(["run","view",String(run.databaseId),"--repo",REPOSITORY,"--json","jobs"]).jobs : [];
  const report = assessBackupHealth({runs,artifacts,jobs,restoreEvidence});
  console.log(JSON.stringify(report,null,2));
  process.exitCode = report.status === "blocked" ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 2; }
}
