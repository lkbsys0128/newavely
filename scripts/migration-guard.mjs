import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// 136 is already recorded on both databases. Never change an existing file's guard.
const firstGuarded = 137;

export function migrationGuard(filename) {
  const match = /^(\d{3})_[a-z0-9_]+\.sql$/.exec(filename);
  if (!match) throw new Error("Expected NNN_lowercase_name.sql");
  const number = match[1];
  if (Number(number) < firstGuarded) return "";
  // Supabase's management API inserts its timestamped history row AFTER the body,
  // before commit. A duplicate must abort that transaction, not silently return.
  return `-- Newavely migration ${number}: ${filename}
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION ${number}';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, ${number}) then
    raise exception 'NEWAVELY_MIGRATION_BUSY ${number}';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = ${number}) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED ${number}';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED ${number}';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '${number}_' or m.version = '${number}'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration ${number}: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED ${number}';
  end if;
end $newavely_once$;

`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const filename = process.argv[2];
  const header = migrationGuard(filename);
  if (!header) throw new Error("Historical migration numbers are immutable.");
  writeFileSync(new URL("../db/" + filename, import.meta.url), header, { flag: "wx" });
  console.log("Created db/" + filename + ". Append the reviewed SQL after the guard.");
}
