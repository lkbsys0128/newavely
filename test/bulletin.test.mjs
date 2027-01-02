import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const { canManageBulletin, bulletinImageType, validBulletinDate } = loadTsModule("../src/lib/bulletin.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
test("only registered admins and owners may publish; every role can view", () => {
  for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
    for (const status of ["active", "care", "new", "inactive"]) {
      assert.equal(canManageBulletin({ role, status }), ["owner", "admin"].includes(role) && ["active", "care"].includes(status));
    }
    assert.ok(getVisibleNavItems(role).some((item) => item.href === "/bulletin"));
  }
  assert.equal(canManageBulletin(null), false);
  assert.ok(getVisibleNavItems(null).some((item) => item.href === "/bulletin"));
});
test("image signatures and actual dates are validated", () => {
  assert.equal(bulletinImageType(new Uint8Array([137,80,78,71,13,10,26,10])), "image/png");
  assert.equal(bulletinImageType(new Uint8Array([255,216,255,224])), "image/jpeg");
  assert.equal(bulletinImageType(new TextEncoder().encode('<svg></svg>')), null);
  assert.equal(bulletinImageType(new Uint8Array()), null);
  assert.equal(validBulletinDate("2026-02-30"), false);
  assert.equal(validBulletinDate("2026-10-18"), true);
});
test("public bulletin uses a dedicated loader and private storage with versioned audited RPC", () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const page = read("../src/app/bulletin/page.tsx");
  const sql = read("../db/050_public_bulletin.sql");
  assert.doesNotMatch(page, /getAppPageData|createServiceRoleClient/);
  assert.match(page, /get_public_bulletin/);
  assert.match(page, /createSignedUrl/);
  assert.match(sql, /'bulletins', 'bulletins', false, 3145728/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /coalesce\(prior.version, 0\) <> p_version/);
  assert.match(sql, /record_audit_log\('bulletin.publish'/);
  assert.ok(read("../db/schema.sql").includes(sql.trim()));
});

test("history requires administration or web draft access and dates are saved independently", () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const sql = read("../db/051_bulletin_history.sql");
  assert.match(sql, /primary key \(event_date\)/);
  assert.match(sql, /order by event_date desc limit 1/);
  assert.match(sql, /if not public.can_manage_bulletin\(\)/);
  assert.match(sql, /where event_date=p_date/);
  assert.match(sql, /not public.is_saved_bulletin_image\(name\)/);
  assert.ok(read("../db/schema.sql").includes(sql.trim()));
  assert.match(read("../src/app/bulletin/page.tsx"), /if \(supabase && \(canEdit \|\| access.includes\("bulletin"\) \|\| access.includes\("publish"\)\)\) \{[\s\S]*get_bulletin_history/);
});

test("bulletin deletion uses admin checks, confirmation and audited versioned RPC", () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const sql = read("../db/067_delete_bulletin.sql");
  assert.ok(read("../db/schema.sql").includes(sql.trim()));
  assert.match(sql, /pg_advisory_xact_lock\(50050\)/);
  assert.match(sql, /prior.version <> p_version/);
  assert.match(sql, /record_audit_log\('bulletin.delete'/);
  assert.match(sql, /from public, anon/);
  const action = read("../src/app/bulletin/actions.ts").split("export async function loadBulletinAnnouncements")[0];
  assert.match(action, /auth.getUser/);
  assert.match(action, /canManageBulletin\(member\)/);
  assert.match(action, /rpc\("delete_bulletin"/);
  assert.doesNotMatch(action, /service.role|\.delete\(/i);
  const dialog = read("../src/components/bulletin-delete-dialog.tsx");
  assert.match(dialog, /showModal/);
  assert.match(dialog, /onCancel/);
  assert.match(dialog, /bulletinDeleteLatest/);
  assert.match(dialog, /locked.current/);
  const page = read("../src/components/bulletin-page.tsx");
  assert.match(page, /manager && bulletin && deleting/);
  assert.match(page, /router.replace\("\/bulletin"\)/);
});
