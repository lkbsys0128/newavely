import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const load = createPrayerModuleLoader();
const { archivedSongs, archiveDraft, selectedSongs } = load("src/lib/prayer-song-archive.ts");
const { startPrayerGenerationSchema, prepareGeneratedPrayer, toGenerationJob } = load("src/lib/prayer-generation.ts");
const { prayerResourceSearchInput, reviewPrayerResources, assemblePrayerResearch, missingPrayerResources } = load("src/lib/prayer-resource-research.ts");
const track = "https://music.bugs.co.kr/track/123";
const pages = ["https://example.com/1.png", "https://example.com/2.png"];
const song = { title: "찬양", detail: "예시 찬양", sourceUrl: track,
  additionalSourceUrls: pages, sourceLabels: { [track]: "가사", [pages[0]]: "악보 1", [pages[1]]: "악보 2" },
  sourceModes: { [pages[0]]: "image", [pages[1]]: "external" } };

const pick = { date: "2026-12-09", entry: song };
const hybrid = { eventDate: "2026-12-16", beforeSongs: [song.detail, "새 곡"], afterSongs: ["새 곡 2", song.detail] };
const picks = { beforeSongs: [pick], afterSongs: [undefined, { ...pick, entry: { ...song, additionalSourceUrls: [...pages].reverse() } }] };
const reuse = selectedSongs(hybrid, picks);
const verifiedAt = new Date().toISOString();
const devotional = { date: hybrid.eventDate, title: "말씀", book: 30, chapter: 1, passage: "아모스 1:9–15",
  sourceUrl: "https://www.duranno.com/qt/", verifiedAt };
const slot = title => ({ identity: { title, artist: "예시", album: "", composer: "", lyricist: "", version: "" },
  lyrics: track, images: [pages[0]], scoreSource: "https://example.com/song", reference: null, lyricsFailure: null, scoreFailure: null });

test("reuse follows explicit slots, never title similarity, and editing detaches a pick", () => {
  const attempt = { ...hybrid, requestId: "aaaaaaaa-0000-4000-8000-000000000001", reuse };
  assert.deepEqual(Object.keys(reuse), ["0", "3"]);
  assert.ok(startPrayerGenerationSchema.safeParse(attempt).success);
  const edited = { ...attempt, beforeSongs: ["다른 버전", "새 곡"] };
  assert.ok(!startPrayerGenerationSchema.safeParse(edited).success);
  assert.deepEqual(Object.keys(selectedSongs(edited, picks)), ["3"]);
  assert.deepEqual(Object.keys(selectedSongs({ ...hybrid, beforeSongs: [] }, picks)), ["1"]);
});

test("initial and retry research exclude reused slots, including unsolicited proposals and vision", async () => {
  const first = prayerResourceSearchInput(hybrid, [], undefined, undefined, reuse);
  assert.deepEqual(JSON.parse(first).songs.map(x => x.index), [1, 2]);
  assert.doesNotMatch(first, /예시 찬양|example.com/);
  const reads = [];
  const state = await reviewPrayerResources(hybrid, { songs: [{ index: 0, identity: slot(song.detail).identity,
    ambiguous: false, lyricsUrls: [track], scores: [] }], devotional: null }, {
    history: [], observedUrls: [track], archive: [{ index: 0, url: track }], reuse,
    read: async url => { reads.push(url); return { status: "blocked" }; },
    verifyScores: async () => { reads.push("vision"); return []; },
  });
  assert.deepEqual(reads, []);
  assert.deepEqual(Array.from(missingPrayerResources(state, reuse), x => x.index), [1,2]);
  state.songs[1] = slot("새 곡");
  const retry = JSON.parse(prayerResourceSearchInput(hybrid, [], state, undefined, reuse));
  assert.deepEqual(retry.songs.map(x => x.index), [2]);
  const partial = assemblePrayerResearch(hybrid, state, reuse);
  assert.equal(partial.result, null);
  assert.ok(partial.draft.issues.every(issue => [4,5].includes(issue.entryIndex)));
  assert.equal(partial.draft.entries[6].sourceModes[pages[1]], "external");
  const completed = assemblePrayerResearch(hybrid, { ...state, devotional, songs: [state.songs[0],slot("새 곡"),slot("새 곡 2"),state.songs[3]] }, reuse);
  const saved = prepareGeneratedPrayer(hybrid, completed.result, { reuse });
  assert.equal(saved.result.songs.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(saved.entries[1])), song);
  assert.deepEqual(JSON.parse(JSON.stringify(saved.entries[6])), picks.afterSongs[1].entry);
  assert.equal(saved.entries[2].detail, "새 곡");
  assert.equal(saved.entries[5].detail, "새 곡 2");
});

test("all reused asks only for the devotional, and history restores the selected versions", () => {
  const input = { eventDate: hybrid.eventDate, beforeSongs: [], afterSongs: [song.detail] };
  const reuse = { 0: pick };
  const query = JSON.parse(prayerResourceSearchInput(input, [], undefined, undefined, reuse));
  assert.deepEqual(query.songs, []);
  assert.equal(query.devotional, true);
  const result = { songs: [], devotional, notes: [] };
  assert.throws(() => prepareGeneratedPrayer(input, result));
  assert.equal(prepareGeneratedPrayer(input, result, { reuse }).entries[3].sourceUrl, track);
  const job = toGenerationJob({ id: "aaaaaaaa-0000-4000-8000-000000000001", event_date: hybrid.eventDate,
    input: { ...input, reuse }, status: "completed", created_at: verifiedAt, updated_at: verifiedAt, result_summary: { songs: null } });
  assert.equal(job.reuse[0].entry.sourceUrl, track);
  assert.equal(job.resultSummary.songs[0].title, song.detail);
});

test("manual history preserves distinct versions and scoped links without other entries or private metadata", () => {
  const items = archivedSongs([
    { event_date: "2026-12-09", entries: [{ ...song, extra: "private" }, { title: "기도", detail: "private" },
      { title: "찬양", detail: "unsafe", sourceUrl: "javascript:void(0)" }] },
    { event_date: "2026-12-02", entries: [{ ...song, detail: "예시찬양" }, { ...song, sourceUrl: "https://example.com/other" }] },
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].date, "2026-12-09");
  assert.doesNotMatch(JSON.stringify(items), /private|unsafe/);
  assert.equal(items[1].entry.sourceLabels[track], undefined);
  const draft = archiveDraft({ eventDate: "2026-12-16", beforeSongs: ["입력한 곡"], afterSongs: [song.detail] }, [undefined, items[0]]);
  assert.deepEqual(JSON.parse(JSON.stringify(draft.entries[4])), song);
  assert.equal(draft.entries[1].detail, "입력한 곡");
  assert.equal(draft.entries[1].sourceUrl, undefined);
  assert.equal(draft.entries[3].detail, "");
});

test("archive only reads with approved members and returns a bounded, song-only page", async () => {
  for (const status of [null, "new", "inactive", "care", "active"]) {
    let reads = 0;
    const client = { auth: { getUser: async () => ({ data: { user: status && { id: "fixture" } } }) },
      from(table) {
        if (table === "prayer_meetings") reads++;
        return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { status } }),
          lte() { return this; }, order() { return this; }, limit(n) {
            assert.equal(n, 25);
            return { data: Array.from({length:n}, (_, i) => ({
              event_date: "2026-12-" + (29-i), entries: [song, {title:"기도",detail:"private"}] })) };
          } };
      } };
    const { listPrayerSongs } = createPrayerModuleLoader({ mocks: {
      "@/lib/supabase/server": { createClient: async () => client },
    } })("src/app/prayer/archive-actions.ts");
    const result = await listPrayerSongs();
    const allowed = ["active", "care"].includes(status);
    assert.equal(reads, Number(allowed));
    assert.equal(Boolean(result), allowed);
    if (allowed) {
      assert.equal(result.songs.length, 1);
      assert.doesNotMatch(JSON.stringify(result), /private/);
      assert.ok(result.next);
    }
  }
});

test("only a live exact archived track removes lyrics from search; score and devotional remain required", async () => {
  const { verifiedArchiveTracks, prayerResourceSearchInput, reviewPrayerResources, assemblePrayerResearch } = load("src/lib/prayer-resource-research.ts");
  const input = { eventDate: "2026-12-16", beforeSongs: [song.detail], afterSongs: ["새 곡"] };
  const archive = [{ index: 0, url: track }];
  const page = { status: "read", kind: "song", title: song.detail, artist: "팀", credits: [], album: "", lyricsPresent: true };
  const read = async () => page;
  const hits = await verifiedArchiveTracks(input, [], archive, read);
  const request = JSON.parse(prayerResourceSearchInput(input, [], undefined, hits));
  assert.deepEqual(request.songs.map(s => s.resources), [["score"], ["lyrics", "score"]]);
  assert.equal(request.devotional, true);
  const state = await reviewPrayerResources(input, { songs: [], devotional: null }, {
    history: [], observedUrls: [], archive, read, verifyScores: async () => [],
  });
  assert.equal(state.songs[0].lyrics, track);
  assert.equal(assemblePrayerResearch(input, state).result, null);
  for (const bad of [{ status: "source_timeout" }, { ...page, lyricsPresent: false }, { ...page, title: "예시 찬양 (Live)" }]) {
    assert.equal((await verifiedArchiveTracks(input, [], archive, async () => bad)).size, 0);
  }
  assert.equal((await verifiedArchiveTracks({ ...input, beforeSongs: [song.detail + " / 다른 팀"] }, [], archive, read)).size, 0);
  assert.equal((await verifiedArchiveTracks(input, [], [...archive, ...archive], read)).size, 0);
  assert.equal((await verifiedArchiveTracks(input, [], [{index:0, url: "https://example.com"}], () => assert.fail())).size, 0);
});
