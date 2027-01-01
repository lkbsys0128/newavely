import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../db/168_music_team_workspace.sql");
const schema = read("../db/schema.sql");
const ui = read("../src/app/ministry/[team]/music-team-operations.tsx");

test("music team migration is additive and included in clean installs", () => {
  const guard = migrationGuard("168_music_team_workspace.sql");
  assert.ok(migration.startsWith(guard));
  assert.ok(schema.includes("-- 168_music_team_workspace.sql\n" + migration.slice(guard.length)));
  for (const name of ["parts", "rotation", "availability", "practice", "retrospective"]) {
    assert.match(migration, new RegExp("create table app_private.music_team_" + name));
    assert.match(migration, new RegExp("alter table app_private.music_team_" + name + " enable row level security"));
  }
  assert.doesNotMatch(migration.slice(guard.length), /(?:insert into|update|delete from|alter table) (?:public\.members|app_private\.worship_(?:music_plans|duties|team_assignments|song_archive|tasks))\b/i);
  assert.match(migration, /revoke all on function public\.read_music_team_workspace\(date\) from public,anon,authenticated,service_role/);
  assert.match(migration, /grant execute on function public\.read_music_team_workspace\(date\) to authenticated/);
});

test("team changes preserve the actor and exact setlist revision boundaries", () => {
  assert.match(migration, /if actor\.role not in \('owner','admin'\)/);
  assert.match(migration, /target_role='owner' and actor\.role<>'owner'/);
  assert.match(migration, /p_member is distinct from actor\.id/);
  assert.match(migration, /where sunday=p_day for share/);
  assert.match(migration, /rev<>p_revision then raise exception 'plan_changed'/);
  assert.match(migration, /p\.plan_revision=rev/);
  assert.match(migration, /previous_time is distinct from p_expected/);
  assert.match(ui, /supabase\.rpc\("mutate_music_team_workspace"/);
  assert.match(ui, /workspace\.error\.code === "PGRST202"/);
  assert.match(ui, /plan\.version === space\.revision/);
  assert.doesNotMatch(ui, /localStorage|service_role|createAdminClient/);
});
