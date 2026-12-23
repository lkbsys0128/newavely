import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";
import { input } from "./helpers/prayer-generation-fixture.mjs";
const { createPrayerGenerationDraft, mergePrayerRegenerationDraft, prayerRegenerationSongs } = createPrayerModuleLoader()("src/lib/prayer-generation-draft.ts");

test("manual recovery preserves date and song order without claiming verified sources", () => {
  const before = JSON.stringify(input);
  const draft = createPrayerGenerationDraft(input);
  assert.equal(draft.eventDate, input.eventDate);
  assert.equal(draft.entries.length, 8);
  assert.deepEqual(Array.from(draft.entries.filter((row) => row.title === "찬양"), (row) => row.detail), [...input.beforeSongs, ...input.afterSongs]);
  assert.equal(draft.entries[4].detail, "");
  assert.ok(draft.entries.every((row) => !row.sourceUrl && !row.additionalSourceUrls));
  assert.equal(JSON.stringify(input), before);
  const shorter = createPrayerGenerationDraft({ ...input, beforeSongs: [], afterSongs: ["one"] });
  assert.equal(shorter.entries.length, 5);
  assert.equal(shorter.entries[2].title, "묵상/나눔");
  assert.equal(shorter.entries[3].detail, "one");
  assert.throws(() => createPrayerGenerationDraft({ ...input, beforeSongs: [], afterSongs: [] }));
});

test("creation has one mode switch and saved AI meetings use the existing editor", () => {
  const page = readFileSync(new URL("../src/components/prayer-meeting-page.tsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../src/app/prayer/page.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/components/prayer-generation-panel.tsx", import.meta.url), "utf8");
  assert.match(page, /aria-label=\{t\("editorPrayerModes"\)\}/);
  assert.match(page, /open=\{creationMode === "ai" && \(creating \|\| !editing\)\}/);
  assert.match(page, /editing && \(!creating \|\| creationMode === "manual"\)/);
  assert.doesNotMatch(page, /generationMounted|generationOpen|찬양으로 만들기/);
  assert.match(route, /editingRequested = canEdit && params.edit === "1"/);
  assert.match(panel, /encodeURIComponent\(job.meetingId\)\}&edit=1/);
  assert.match(panel, /<details className="prayer-generation-history"/);
  assert.match(panel, /pollNotice \|\| notice\?\.error \?/);
  assert.match(panel, /generationEnabled && !activeJob\(job\)/);
  assert.doesNotMatch(panel, /진행 상태 확인|목록 새로고침/);
});

test("recovery is an explicit unsaved create through the registered-member editor, never overwrite", () => {
  const page = readFileSync(new URL("../src/components/prayer-meeting-page.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/components/prayer-generation-panel.tsx", import.meta.url), "utf8");
  assert.match(page, /canEdit && creating/);
  assert.match(page, /id: replacement\?\.id \?\? \(generationDraft \? null : meeting\?\.id/);
  assert.match(page, /version: replacement\?\.version \?\? \(generationDraft \? 0 : meeting\?\.version/);
  assert.match(page, /savePrayerMeeting/);
  assert.match(panel, /onEditDraft && \["needs_input", "failed"\]/);
  assert.match(panel, /onEditDraft\(\{ \.\.\.jobDraft\(job\), savedDraft: job.draft \}\)/);
});

test("a regeneration draft keeps prayer assignments and custom rows in place", () => {
  const prayer = { title: "기도", detail: "시작 기도 — 담당자" };
  const closing = { title: "기도", detail: "마무리 기도 — 담당자" };
  const announcement = { title: "공동체 안내", detail: "직접 작성한 안내" };
  const original = [prayer, { title: "찬양", detail: "기존 앞 찬양" }, announcement,
    { title: "묵상/나눔", detail: "기존 말씀" }, { title: "찬양", detail: "기존 뒤 찬양" }, closing];
  const songs = prayerRegenerationSongs(original);
  assert.equal(JSON.stringify(songs), JSON.stringify({ beforeSongs: ["기존 앞 찬양"], afterSongs: ["기존 뒤 찬양"] }));
  const draft = createPrayerGenerationDraft({ ...input, beforeSongs: ["새 찬양 1", "새 찬양 2"], afterSongs: [] });
  const updated = mergePrayerRegenerationDraft(original, draft.entries);
  assert.deepEqual(Array.from(updated, (row) => row.detail), [
    prayer.detail, "새 찬양 1", "새 찬양 2", announcement.detail, "기존 말씀", closing.detail,
  ]);
  assert.equal(updated[0], prayer);
  assert.equal(updated.at(-1), closing);
});

test("regeneration of a program without songs can add songs without losing its closing prayer", () => {
  const devotional = { title: "묵상/나눔", detail: "이전 말씀" };
  const closing = { title: "기도", detail: "기존 마무리 기도" };
  const original = [devotional, closing];
  const draft = createPrayerGenerationDraft({ ...input, beforeSongs: [], afterSongs: ["새 뒤 찬양"] });
  const updated = mergePrayerRegenerationDraft(original, draft.entries);
  assert.deepEqual(Array.from(updated, (row) => row.detail), [devotional.detail, "새 뒤 찬양", closing.detail]);
});
