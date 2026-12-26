import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

test("member snapshots are deduplicated only inside a real RSC request", { timeout: 30000 }, () => {
  const output = execFileSync(process.execPath, ["--conditions=react-server", "scripts/audit/verify-request-member-cache.mjs"], { encoding: "utf8", timeout: 25000 });
  const result = JSON.parse(output.trim());
  assert.equal(result.beforeMemberReads, 2);
  assert.equal(result.afterMemberReads, 1);
  assert.deepEqual(result.measuredMemberReads, [1, 1]);
  assert.equal(result.roleStateCases, 28);
  assert.equal(result.concurrentRenders, 10);
  assert.equal(result.freshActions, true);
  assert.equal(result.sermonPageRoleCases, 28);
  assert.equal(result.linksPageRoleCases, 28);
  assert.equal(result.linksAuthReads, 1);
  assert.equal(result.linksMemberReads, 1);
  assert.equal(result.linksAnonymousUnlinkedAndErrors, true);
});

test("render consumers share a minimal reader while actions retain the default fresh path", () => {
  for (const file of ["src/lib/supabase/render-navigation.ts", "src/app/prayer/page.tsx", "src/app/bulletin/page.tsx", "src/app/sermons/page.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /getRenderMemberRow\(supabase, user.id\)/);
  }
  assert.match(readFileSync("src/lib/app-page-data.ts", "utf8"), /renderSnapshot: true/);
  assert.doesNotMatch(readFileSync("src/app/actions.ts", "utf8"), /renderSnapshot|getRenderMemberRow/);
  assert.doesNotMatch(readFileSync("src/app/sermons/actions.ts", "utf8"), /renderSnapshot|getRenderMemberRow/);
  const reader = readFileSync("src/lib/supabase/current-member-row.ts", "utf8");
  assert.match(reader, /import "server-only"/);
  assert.match(reader, /cache\(readCurrentMemberRow\)/);
  assert.doesNotMatch(reader, /unstable_cache|service.role|Map\(|localStorage/);
});
