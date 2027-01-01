import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadModule, parseSync } from "libpg-query";
import { approvalKey, migrationPlan, migrationsFromDisk } from "./role-lab-migrations.mjs";
import { migrationGuard } from "./migration-guard.mjs";

// Run only in credential-free jobs. Use PostgreSQL's statement boundaries, including
// comments, quoted strings and dollar-quoted function bodies, not split(";").
await loadModule();
const simpleName = name => typeof name === "string" && /^[a-z_][a-z0-9_]{0,62}$/.test(name);
const applicationName = name => simpleName(name) && !/^(?:role_lab|lab_|pg_)/.test(name);
const publicTable = rel => rel?.schemaname === "public" && rel.relpersistence === "p" && applicationName(rel.relname);
const names = parts => parts?.map(part => part.String.sval) ?? [];
const types = new Set(["text", "varchar", "uuid", "bool", "boolean", "int2", "int4", "int8", "numeric",
  "date", "time", "timestamp", "timestamptz", "jsonb", "json", "float4", "float8", "void"]);

function simpleType(type) {
  const path = names(type?.names);
  if (path.length === 2 && path[0] === "pg_catalog") path.shift();
  if (path.length !== 1 || !types.has(path[0]) || type.pct_type || type.typmods || type.arrayBounds) return null;
  return path[0];
}

function column(def, creating) {
  return simpleName(def?.colname) && simpleType(def.typeName) && !def.collClause &&
    (def.constraints ?? []).every(({ Constraint: rule }) =>
      ["CONSTR_NULL", "CONSTR_NOTNULL"].includes(rule.contype) ||
      (creating && rule.contype === "CONSTR_PRIMARY") ||
      (rule.contype === "CONSTR_DEFAULT" && rule.raw_expr?.A_Const));
}

function signature(path, args) {
  const [schema, name] = names(path);
  if (path.length !== 2 || !["public","app_private"].includes(schema) || !applicationName(name) ||
      args.some(arg => !arg)) return null;
  return schema + "." + name + "(" + args.join(",") + ")";
}

function routine(fn) {
  if (fn.is_procedure || fn.sql_body || !simpleType(fn.returnType)) return null;
  const args = [];
  for (const { FunctionParameter: param } of fn.parameters ?? []) {
    if (!["FUNC_PARAM_IN","FUNC_PARAM_DEFAULT","FUNC_PARAM_TABLE"].includes(param.mode) ||
        !simpleType(param.argType) || (param.defexpr && !param.defexpr.A_Const)) return null;
    if (param.mode !== "FUNC_PARAM_TABLE") args.push(simpleType(param.argType));
  }
  let body, language;
  for (const { DefElem: { defname, arg } } of fn.options) {
    if (defname === "language") language = arg.String.sval;
    else if (defname === "as" && arg.List.items.length === 1) body = arg.List.items[0].String.sval;
    else if (defname === "security" && arg.Boolean?.boolval === false) continue;
    else if (defname === "set" && arg.VariableSetStmt?.name === "search_path" &&
      arg.VariableSetStmt.kind === "VAR_SET_VALUE" &&
      arg.VariableSetStmt.args.every(a => ["","pg_catalog","public"].includes(a.A_Const?.sval?.sval))) continue;
    else if (!["volatility","strict","parallel"].includes(defname)) return null;
  }
  // Only invoker routines. Treat opaque/dynamic code and writes conservatively,
  // even when a match is in a comment. No routine is invoked by this migration.
  if (!body || !["sql","plpgsql"].includes(language) ||
      /["\\]|\b(?:execute|insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|copy|call|do|into|set|reset|set_config|notify|listen|vacuum|refresh|commit|rollback)\b/i.test(body) ||
      /\b(?:auth|storage|vault|net|cron|extensions|role_lab_sync)\s*\.|\b(?:role_lab|lab_|dblink|pg_|lo_|http_)\w*/i.test(body)) return null;
  if (language === "sql") {
    const statements = parseSync(body).stmts;
    if (statements.length !== 1 || !statements[0].stmt.SelectStmt) return null;
  }
  return signature(fn.funcname, args);
}

function revokedRoutine(grant) {
  if (grant.is_grant || grant.objtype !== "OBJECT_FUNCTION" || grant.objects.length !== 1 ||
      grant.behavior !== "DROP_RESTRICT" || grant.grant_option || grant.grantor ||
      grant.privileges?.some(p => p.AccessPriv.priv_name !== "execute") ||
      !grant.grantees.some(r => r.RoleSpec.roletype === "ROLESPEC_PUBLIC") ||
      !grant.grantees.every(r => r.RoleSpec.roletype === "ROLESPEC_PUBLIC" ||
        ["anon","authenticated"].includes(r.RoleSpec.rolename))) return null;
  const obj = grant.objects[0].ObjectWithArgs;
  if (obj.args_unspecified) return null;
  return signature(obj.objname, (obj.objargs ?? []).map(a => simpleType(a.TypeName)));
}

export function automatic(sql) {
  try {
    const { stmts } = parseSync(sql);
    const tables = new Set(), routines = new Set();
    for (const { stmt } of stmts) {
      const { CreateStmt: table, AlterTableStmt: alter, IndexStmt: index, CreateFunctionStmt: fn } = stmt;
      if (table && publicTable(table.relation) && !table.if_not_exists && !table.inhRelations &&
          !table.partspec && !table.partbound && !table.ofTypename && !table.accessMethod &&
          !table.tablespacename && !table.options && table.tableElts?.every(e => column(e.ColumnDef, true))) {
        tables.add(table.relation.relname);
      } else if (alter?.objtype === "OBJECT_TABLE" && publicTable(alter.relation) && !alter.missing_ok) {
        for (const { AlterTableCmd: cmd } of alter.cmds) {
          if (cmd.subtype === "AT_EnableRowSecurity" && tables.delete(alter.relation.relname)) continue;
          if (cmd.subtype !== "AT_AddColumn" || !column(cmd.def.ColumnDef, false)) return false;
        }
      } else if (index && publicTable(index.relation) && index.accessMethod === "btree" &&
          !index.unique && !index.concurrent && !index.whereClause && !index.indexIncludingParams &&
          !index.options && !index.tableSpace && index.indexParams.every(({ IndexElem: el }) =>
            simpleName(el.name) && !el.expr && !el.collation && !el.opclass)) {
        continue;
      } else if (fn) {
        const key = routine(fn);
        if (!key) return false;
        routines.add(key);
      } else if (!stmt.GrantStmt || !routines.delete(revokedRoutine(stmt.GrantStmt))) return false;
    }
    return stmts.length > 0 && tables.size === 0 && routines.size === 0;
  } catch {
    return false; // Unknown syntax or parser errors must never generate an approval.
  }
}

// Only the exact generated prologue can be excluded from automatic classification.
// The full original file (including its guard) is still hashed and executed.
function reviewedBody(item) {
  const guard = migrationGuard(item.filename);
  if (!guard) return item.sql;
  if (!item.sql.startsWith(guard)) {
    throw new Error(item.filename + ": missing or modified migration guard. Use node scripts/migration-guard.mjs NNN_name.sql");
  }
  const body = item.sql.slice(guard.length);
  const { stmts } = parseSync(body);
  if (!stmts.length || stmts.some(({ stmt }) => stmt.TransactionStmt)) {
    throw new Error(item.filename + ": migration must have a body without transaction control.");
  }
  return body;
}

export function validateMigrationChanges(plan, changes) {
  if (changes.some(([, file]) => file === "schema.sql") &&
      !changes.some(([status, file]) => status === "A" && file !== "schema.sql")) {
    throw new Error("db/schema.sql changed without a new numbered migration.");
  }
  const checked = [];
  for (const [status, filename] of changes) {
    if (filename === "schema.sql") continue;
    const item = plan.find(m => m.filename === filename);
    if (status !== "A" || !item?.sql) throw new Error("Append a new numbered migration; do not edit migration history.");
    checked.push({ item, body: reviewedBody(item) });
  }
  return checked;
}

export function preflight(plan, changes) {
  return validateMigrationChanges(plan, changes).filter(({ item, body }) =>
    !automatic(body) && !item.approved).map(({ item }) => approvalKey(item));
}

export function automaticKeys(entries) {
  return migrationPlan(entries).filter(item => item.sql && automatic(reviewedBody(item))).map(approvalKey).join(" ");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.env.LAB_PR_BASE;
  if (base !== undefined) {
    if (!/^[0-9a-f]{40}$/.test(base)) throw new Error("Expected PR base SHA");
    const diff = execFileSync("git", ["diff","--no-renames","--name-status","-z",base,"HEAD","--","db/"], { encoding: "utf8" });
    const parts = diff.split("\0");
    const changes = [];
    for (let i = 0; i < parts.length - 1; i += 2) changes.push([parts[i], parts[i+1].slice(3)]);
    const failures = preflight(migrationPlan(migrationsFromDisk(), process.env.ROLE_LAB_SQL_APPROVALS), changes);
    for (const key of failures) console.error("::error file=db/" + key.split(":")[0] +
      "::Test DB review required before merge. See docs/role-lab.md. ROLE_LAB_SQL_APPROVALS: " + key);
    if (failures.length) process.exitCode = 1;
  } else {
    const keys = automaticKeys(migrationsFromDisk());
    appendFileSync(process.env.GITHUB_OUTPUT, "approved=" + keys + "\n");
  }
}
