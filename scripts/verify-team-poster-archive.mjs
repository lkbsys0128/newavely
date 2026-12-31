// Opt-in integration check. No HTTP route or scheduled job runs this script.
// Only identity and the approved Sunday are fixtures. Use the real server
// actions, signed transfers and importer, never live bulletin or member data.
import assert from "node:assert/strict";
import { createPrayerModuleLoader } from "../test/helpers/load-prayer-module.mjs";

const day = "2099-12-27";
const revision = 1;
const base = "src/app/worship/announcements/";
const { VERCEL_ENV, VERCEL_GIT_COMMIT_REF, POSTER_PREVIEW_STORAGE_KEY, ROLE_LAB_ENABLED } = process.env;
const env = { VERCEL_ENV, VERCEL_GIT_COMMIT_REF, POSTER_PREVIEW_STORAGE_KEY, ROLE_LAB_ENABLED };
const source = { day, revision, approved: true, approvedAt: "2099-12-27T18:00:00Z" };
function fixture(teams) {
  return createPrayerModuleLoader({ env, mocks: {
    "server-only": {},
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({
      user: { id: "poster-fixture" },
      supabase: { rpc: async (name, args) => {
        assert.equal(name, "read_weekly_announcements");
        assert.equal(args.p_day, day);
        return { data: source };
      } },
    }) },
    "@/lib/supabase/render-navigation": { getRenderNavigation: async () => ({ role: "member" }) },
    "@/lib/supabase/worship-team-access": { myWorshipAccess: async () => ({ teams }) },
  } });
}

let step = "Preview scope";
try {
  assert.equal(process.argv[2], "--verify-preview");
  const load = fixture(["service"]);
  const { archiveOrigin, archiveEnabled } = load(base + "archive-settings.ts");
  assert.equal(archiveOrigin, "https://xghrctxjtjnnhnpqvzav.supabase.co");
  assert(archiveEnabled());
  step = "operator and revision checks";
  const actions = base + "project-archive.ts";
  const api = load(actions);
  const denied = fixture([])(actions);
  assert.equal((await denied.prepareTeamUpload(day, revision)).status, "denied");
  assert.equal((await api.prepareTeamUpload(day, revision + 1)).status, "changed");

  const { projectFile, readProject } = load(base + "studio-project.ts");
  const draft = { title: "팀 보관함 저장 검증", body: "첫 줄\n두 번째 줄", theme: "sky",
    composition: "arch", checked: true, phase: "start" };
  const raw = projectFile(day, revision, [draft], false);
  step = "initial list";
  const before = await api.listTeamProjects(day, revision);
  assert.equal(before.status, "ok");
  // Keep exactly one synthetic copy for rechecks. Never replace or delete a file.
  assert(before.value.length <= 1);
  let file = before.value[0]?.file;
  if (!file) {
    step = "sign upload";
    const target = await api.prepareTeamUpload(day, revision);
    assert.equal(target.status, "ok");
    file = target.value.file;
    step = "upload";
    const upload = new FormData();
    upload.append("cacheControl", "0");
    upload.append("", new Blob([raw], { type: "application/json" }), file);
    assert.equal(new URL(target.value.url).origin, archiveOrigin);
    const response = await fetch(target.value.url, { method: "PUT", body: upload,
      redirect: "error", headers: { "x-upsert": "false" } });
    step += " HTTP " + response.status;
    assert(response.ok);
  }

  step = "new session list";
  const fresh = fixture(["service"])(actions);
  const list = await fresh.listTeamProjects(day, revision);
  assert.equal(list.value.length, 1);
  assert.equal(list.value[0].file, file);
  assert.equal(list.value[0].bytes, Buffer.byteLength(raw));
  step = "private access";
  assert.equal((await denied.openTeamProject(day, revision, file)).status, "denied");
  assert.equal((await fresh.openTeamProject(day, revision + 1, file)).status, "changed");
  const link = await fresh.openTeamProject(day, revision, file);
  assert.equal(link.status, "ok");
  const url = new URL(link.value);
  assert.equal(url.origin, archiveOrigin);
  const anonymous = await fetch(archiveOrigin + url.pathname.replace("/object/sign/", "/object/public/"),
    { redirect: "error", cache: "no-store" });
  assert([400, 401, 403, 404].includes(anonymous.status));

  step = "download";
  const read = await fetch(link.value, { redirect: "error", cache: "no-store" });
  assert(read.ok);
  const actual = await read.text();
  assert.equal(actual, raw);
  step = "project import";
  const restored = readProject(actual, day, revision,
    [{ ...draft, title: "edited", body: "edited", theme: "trip", composition: "paper" }]);
  assert.equal(projectFile(day, revision, restored.slides, restored.large), raw);
  assert.equal(restored.slides[0].checked, false);
  console.log("POSTER-ARCHIVE-RESULT PASS", before.value.length ? "recheck" : "new upload",
    list.value[0].bytes, "bytes identical, public read denied, review reset");
} catch {
  // Never log credentials, signed URLs, project contents or third-party errors.
  console.error("POSTER-ARCHIVE-RESULT FAIL", step);
  process.exitCode = 1;
}
