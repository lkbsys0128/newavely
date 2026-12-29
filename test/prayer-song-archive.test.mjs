import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const load = createPrayerModuleLoader();
const { archivedSongs, archiveDraft } = load("src/lib/prayer-song-archive.ts");
const track = "https://music.bugs.co.kr/track/123";
const pages = ["https://example.com/1.png", "https://example.com/2.png"];
const song = { title: "찬양", detail: "예시 찬양", sourceUrl: track,
  additionalSourceUrls: pages, sourceLabels: { [track]: "가사", [pages[0]]: "악보 1", [pages[1]]: "악보 2" },
  sourceModes: { [pages[0]]: "image", [pages[1]]: "external" } };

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
