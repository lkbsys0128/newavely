import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const day = "2026-12-27";
const file = "24809fc1-c184-4a4e-be93-f38cb8ba4efb.json";
const settings = { public: false, allowed_mime_types: ["application/json"], file_size_limit: 32_000_000 };
function fixture({ approval = "ok", config = settings, env = {}, missing = false } = {}) {
  const calls = [];
  const storage = {
    getBucket: async id => {
      calls.push(id);
      return missing ? { error: { statusCode: "404" } } : { data: config };
    },
    createBucket: async (id, options) => {
      assert.equal(id, "newavely-poster-projects");
      assert.equal(options.public, false);
      assert.equal(options.fileSizeLimit, settings.file_size_limit);
      assert.equal(String(options.allowedMimeTypes), "application/json");
      missing = false;
      calls.push("create");
    },
    from: id => {
      assert.equal(id, "newavely-poster-projects");
      return {
        list: async (path, options) => {
          assert.equal(path, day + "/r7");
          assert.equal(options.limit, 10);
          assert.equal(options.sortBy.order, "desc");
          const item = { name: file, created_at: "2026-12-27T19:00:00Z", metadata: { size: 342, private: true } };
          return { data: [item, { ...item, name: "other.json" }, { ...item, metadata: { size: 40_000_000 } }] };
        },
        createSignedUploadUrl: async (path, options) => {
          assert.equal(options.upsert, false);
          calls.push(path);
          return { data: { signedUrl: "signed-upload" } };
        },
        createSignedUrl: async (path, seconds) => {
          assert.equal(path, day + "/r7/" + file);
          assert.equal(seconds, 30);
          return { data: { signedUrl: "signed-read" } };
        },
      };
    },
  };
  const load = createPrayerModuleLoader({
    env: { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature/native-announcement-slides",
      POSTER_PREVIEW_STORAGE_KEY: "preview-test", NEXT_PUBLIC_SUPABASE_URL: "https://other.example", ...env },
    mocks: {
      "./slide-action": { checkSlideApproval: async (date, revision) => date === day && revision === 7 ? approval : "changed" },
      "server-only": {},
      "@supabase/supabase-js": { createClient: (url, key) => {
        assert.equal(url, "https://xghrctxjtjnnhnpqvzav.supabase.co");
        assert.equal(key, "preview-test");
        return { storage };
      } },
    },
  });
  return { ...load("src/app/worship/announcements/project-archive.ts"), calls };
}

test("archive requires an isolated Preview, authorized operator and live approval for every request", async () => {
  for (const [options, expected] of [
    [{ env: { VERCEL_ENV: "production" } }, "unavailable"],
    [{ env: { ROLE_LAB_ENABLED: "true" } }, "unavailable"],
    [{ env: { VERCEL_GIT_COMMIT_REF: "other" } }, "unavailable"],
    [{ env: { POSTER_PREVIEW_STORAGE_KEY: "" } }, "unavailable"],
    [{ approval: "denied" }, "denied"], [{ approval: "changed" }, "changed"],
  ]) {
    const api = fixture(options);
    for (const fn of [api.listTeamProjects, api.prepareTeamUpload, api.openTeamProject])
      assert.equal((await fn(day, 7, file)).status, expected);
    assert.equal(api.calls.length, 0);
  }
});

test("read-only visits never create storage, saves use unique paths and never overwrite", async () => {
  const api = fixture({ missing: true });
  assert.equal((await api.listTeamProjects(day, 7)).value.length, 0);
  assert.equal(api.calls.length, 1);
  const first = await api.prepareTeamUpload(day, 7);
  const second = await api.prepareTeamUpload(day, 7);
  assert.equal(first.value.url, "signed-upload");
  assert.notEqual(first.value.file, second.value.file);
  assert(api.calls.includes(day + "/r7/" + first.value.file));
  assert.equal(api.calls.filter(c => c === "create").length, 1);
});

test("unsafe settings, including a bucket creation race, fail closed", async () => {
  for (const patch of [{ public: true }, { file_size_limit: null }, { allowed_mime_types: ["text/html"] }]) {
    const api = fixture({ missing: true, config: { ...settings, ...patch } });
    assert.equal((await api.prepareTeamUpload(day, 7)).status, "unavailable");
    assert.equal((await api.listTeamProjects(day, 7)).status, "unavailable");
    assert.equal((await api.openTeamProject(day, 7, file)).status, "unavailable");
  }
});

test("only matching revision files are shared with limited metadata and short read links", async () => {
  const api = fixture();
  for (const input of ["../r6/" + file, "https://example.org", {}, file + ".html"])
    assert.equal((await api.openTeamProject(day, 7, input)).status, "denied");
  assert.equal((await api.openTeamProject(day, 6, file)).status, "changed");
  assert.equal((await api.openTeamProject("2027-01-03", 7, file)).status, "changed");
  assert.equal(api.calls.length, 0);
  const list = await api.listTeamProjects(day, 7);
  assert.equal(list.value.length, 1);
  assert.deepEqual(Object.keys(list.value[0]).sort(), ["bytes", "file", "savedAt"]);
  assert.equal((await api.openTeamProject(day, 7, file)).value, "signed-read");
});
