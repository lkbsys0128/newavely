import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectionEnv } from "./role-lab-migrations.mjs";

const local = name => fileURLToPath(new URL(name, import.meta.url));
const prod = "pyunaujrwxyymjdqcjtx";
const snapshotPath = name => join(process.env.RUNNER_TEMP, "db-drift-" + name + ".json");

export function dbEnvironment(target, raw) {
  if (target === "lab") return connectionEnv(raw);
  try {
    const u = new URL(raw);
    const direct = u.hostname === "db." + prod + ".supabase.co" && u.username === "postgres";
    const pooler = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname) && u.username === "postgres." + prod;
    const password = decodeURIComponent(u.password);
    if (target === "production" && (direct || pooler) && ["postgres:", "postgresql:"].includes(u.protocol)
        && (!u.port || u.port === "5432") && u.pathname === "/postgres" && !u.hash
        && password && !/[\r\n\0]/.test(password)) {
      // Do not forward URI options, inherited libpq settings or a password on argv.
      return { PGHOST:u.hostname, PGUSER:u.username, PGPASSWORD:password, PGPORT:"5432",
        PGDATABASE:"postgres", PGCONNECT_TIMEOUT:"12", PGSSLMODE:"verify-full",
        PGSSLROOTCERT:local("supabase-prod-ca-2021.crt") };
    }
  } catch { /* Never print the URI. */ }
  throw new Error("Expected production direct or session-pooler connection");
}

export function compare(prodSnapshot, labSnapshot, exceptions) {
  const changed = [];
  for (const [label,snapshot] of [["production",prodSnapshot],["lab",labSnapshot]]) {
    if (snapshot.unsafe_tables !== 0 || snapshot.auto_grants !== 0) changed.push(label + " unsafe privileges");
    if (!snapshot.objects?.["relation:public.members"] || !snapshot.objects["bucket:bulletin-assets"]) {
      throw new Error("Incomplete catalog snapshot");
    }
  }
  const keys = new Set([...Object.keys(prodSnapshot.objects),...Object.keys(labSnapshot.objects),...Object.keys(exceptions)]);
  for (const key of keys) {
    const a = prodSnapshot.objects[key] ?? null;
    const b = labSnapshot.objects[key] ?? null;
    const expected = exceptions[key];
    if (expected ? a !== expected[0] || b !== expected[1] : a !== b) changed.push(key);
  }
  return changed;
}

function snapshot(target) {
  const env = dbEnvironment(target, process.env.DATABASE_URI);
  const sql = readFileSync(local("db-drift.sql"), "utf8").trim().replace(/;$/, "");
  const result = spawnSync("psql", ["-X","-qAt","-w","-v","ON_ERROR_STOP=1","-f","-"], {
    env: { ...env, PGOPTIONS:"-c default_transaction_read_only=on -c statement_timeout=30000" },
    encoding:"utf8",timeout:50000,
    input:"begin read only; set local search_path = public, extensions; select row_to_json(s) from (" + sql + ") s; rollback;"
  });
  if (result.status !== 0) {
    const reason = result.stderr?.match(/certificate|timeout|authentication failed|permission denied|could not translate host name|syntax error/i)?.[0];
    throw new Error(target + " snapshot failed: " + (reason ?? "check connection and query"));
  }
  writeFileSync(snapshotPath(target), result.stdout, { mode:0o600, flag:"wx" });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  if (command === "compare") {
    const read = path => JSON.parse(readFileSync(path, "utf8"));
    const changed = compare(read(snapshotPath("production")),read(snapshotPath("lab")),read(local("db-drift-exceptions.json")));
    if (changed.length) {
      console.error("::error::Unexpected DB drift (" + changed.length + "). Review before changing grants.");
      for (const key of changed.slice(0,30)) console.error("Object: " + key.replace(/[^a-zA-Z0-9_ :.,()-]/g,"_").slice(0,160));
      process.exitCode = 1;
    } else console.log("Catalog and privileges match the reviewed role-lab boundaries.");
  } else snapshot(command);
}
