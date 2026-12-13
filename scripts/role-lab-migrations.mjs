import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const db = new URL("../db/", import.meta.url);
const project = "xghrctxjtjnnhnpqvzav";
const digest = value => createHash("sha256").update(value).digest("hex");

export function connectionEnv(raw) {
  // Never forward a URI or inherited libpq options to psql.
  try {
    const u = new URL(raw);
    const password = decodeURIComponent(u.password);
    if (u.protocol === "postgresql:" && u.username === "postgres." + project &&
        /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname) &&
        u.port === "5432" && u.pathname === "/postgres" && !u.search && !u.hash &&
        password && !/[\r\n\0]/.test(password) && password !== "[YOUR-PASSWORD]") {
      return {
        PGHOST: u.hostname, PGPORT: "5432", PGUSER: u.username, PGPASSWORD: password,
        PGDATABASE: "postgres", PGCONNECT_TIMEOUT: "12", PGSSLMODE: "verify-full",
        PGSSLROOTCERT: fileURLToPath(new URL("supabase-prod-ca-2021.crt", import.meta.url)),
        PGOPTIONS: "-c statement_timeout=90000",
      };
    }
  } catch { /* URL exceptions can contain credentials. */ }
  throw new Error("Expected ROLE_LAB_DB_URL for the dedicated test session pooler (5432)");
}

// Deliberately narrow grammar. Functions, policy/privilege changes, DML and
// everything else need a separate approval bound to the exact file and bytes.
const addColumn = /^alter table public\.[a-z_]\w* add column (?:if not exists )?[a-z_]\w* (?:text|uuid|boolean|integer|bigint|date|timestamptz|jsonb)(?: default (?:true|false|null|\d+))?(?: not null)?$/i;
const addIndex = /^create index (?:if not exists )?[a-z_]\w* on public\.[a-z_]\w* *\( *[a-z_]\w*(?: *, *[a-z_]\w*)* *\)$/i;
export function automatic(sql) {
  const statements = sql.replace(/^[ \t]*--[^\r\n]*/gm, "").split(";")
    .map(s => s.trim().replace(/\s+/g, " ")).filter(Boolean);
  return statements.length > 0 && statements.every(s => addColumn.test(s) || addIndex.test(s));
}

export function migrationPlan(entries, approvals = "") {
  const approved = new Set(approvals.split(/\s+/));
  const baseline = [];
  const pending = [];
  for (const [filename, bytes] of entries) {
    if (filename === "schema.sql") continue;
    if (!/^[0-9]{3}_[a-z0-9_]+\.sql$/.test(filename)) throw new Error("Unexpected db/ entry");
    const version = Number(filename.slice(0, 3));
    const sha256 = digest(bytes);
    if (version <= 74) {
      baseline.push(filename + ":" + sha256);
      continue;
    }
    if (version !== 75 + pending.length) throw new Error("Duplicate or missing role lab migration: " + filename);
    const sql = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!sql.trim() || sql.includes("\0")) throw new Error("Invalid SQL: " + filename);
    pending.push({ version, filename, sha256, sql,
      approved: automatic(sql) || approved.has(filename + ":" + sha256) });
  }
  const sha256 = digest(baseline.join("\n"));
  if (sha256 !== "c57a80e05ed500693286bac0e836027b034d942f5af303c7d0f7828b6d293ae6")
    throw new Error("Role lab baseline through 074 changed; add a new migration instead");
  return [{ version: 74, filename: "baseline_074", sha256 }, ...pending];
}

export function migrationSql(plan) {
  const template = readFileSync(new URL("role-lab-migrate.sql", import.meta.url), "utf8");
  return template.replace("__PLAN_HEX__", Buffer.from(JSON.stringify(plan)).toString("hex"));
}

export function migrationsFromDisk() {
  return readdirSync(db, { withFileTypes: true }).map(file => {
    if (!file.isFile()) throw new Error("Only regular files are supported under db/");
    return [file.name, readFileSync(new URL(file.name, db))];
  }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export function migrateLab(entries = migrationsFromDisk(), env = process.env, run = spawnSync) {
  const plan = migrationPlan(entries, env.ROLE_LAB_SQL_APPROVALS);
  const url = env.ROLE_LAB_DB_URL;
  if (!url && plan.length === 1) {
    console.log("::warning::No migrations after 074; configure ROLE_LAB_DB_URL before the next migration.");
    return;
  }
  const result = run("psql", ["-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    input: migrationSql(plan), env: connectionEnv(url), encoding: "utf8", timeout: 120000,
  });
  if (result.status !== 0) {
    // Do not emit database errors, connection details or SQL in public CI logs.
    const reason = result.stderr?.match(/LAB_(?:HISTORY_MISMATCH|GUARD_FAILED|(?:REVIEW_REQUIRED|SQL_FAILED) \d{3}_\w+\.sql(?: [0-9A-Z]{5})?)/);
    throw new Error(reason?.[0] ?? "Role lab migration failed; check test connection and ledger");
  }
  console.log("Role lab ledger and guards verified through " + plan.at(-1).version);
}
