import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const load = createPrayerModuleLoader();
const { reviewPrayerResources, assemblePrayerResearch, prayerResourceSearchInput, prayerResearchHints } = load("src/lib/prayer-resource-research.ts");
const { createPrayerSourceReader } = load("src/lib/prayer-source-reader.ts");
const { publicScoreReference } = load("src/lib/prayer-resource-links.ts");
const input = { eventDate: "2026-12-23", beforeSongs: ["정직한 예배"], afterSongs: ["주님을 바라봅니다", "더 원합니다"] };
const songs = [
  { title: "정직한 예배", artist: "제이어스", lyrics: "https://music.bugs.co.kr/track/32985502", score: "https://www.jstore.kr/MUSIC-SCORE/view/3601057" },
  { title: "주님을 바라봅니다", artist: "위클레시아", lyrics: "https://music.bugs.co.kr/track/33105024", score: "https://blog.naver.com/tonghouse510/223430610022" },
  { title: "더 원합니다", artist: "Jworship", lyrics: "https://music.bugs.co.kr/track/4281843", score: "https://wonjufellowshipchurch.org/default/img/files/07-07-2024_WFC.pdf#page=5" },
];
const dateSource = "https://www.duranno.com/qt/view/bible.asp?qtDate=2026-12-23";
const identity = ({ title, artist }) => ({ title, artist, composer: "", lyricist: "", album: "", version: "" });
const songPage = (song, lyricsPresent = true) => ({ status: "read", kind: "song", title: song.title, artist: song.artist,
  lyricsPresent, credits: [], album: "" });
const row = (song, index) => ({ index, identity: identity(song), ambiguous: false, lyricsUrls: [song.lyrics],
  scores: [{ sourceUrl: song.score, imageUrls: [] }] });
const devotional = { date: input.eventDate, title: "검증용 말씀", book: 30, chapter: 6, passage: "아모스 6:8-14", sourceUrl: dateSource };
const devotionalPage = { status: "read", kind: "devotional", date: "2026.12.23", title: devotional.title, passage: devotional.passage };

test("12/23 keeps a browser source, publisher page and inline PDF in the private draft", async () => {
  const download = "https://ujch.org/File/Download?paramFileU=157113#page=2";
  const church = "https://ujch.org/Board/Detail/76/157110";
  const publisher = "https://v2.akbotong.com/score/MS26B27A001";
  const specified = { ...input, beforeSongs: ["정직한 예배 / 제이어스"], afterSongs: ["주님을 바라봅니다 / 위클레시아", "더 원합니다 / Jworship"] };
  const proposals = songs.map(row);
  proposals[0].scores.unshift({ sourceUrl: download, imageUrls: [] });
  proposals[1].scores = [{ sourceUrl: publisher, imageUrls: [] }];
  const responses = new Map(songs.map((song) => [song.lyrics, songPage(song)]));
  responses.set(songs[0].lyrics, songPage({ ...songs[0], title: "정직한 예배 (Live)", artist: "제이어스(J-Us)" }));
  responses.set(songs[2].lyrics, songPage({ ...songs[2], title: "더 원합니다 (feat. 김소중)" }));
  const state = await reviewPrayerResources(specified, { songs: proposals, devotional }, {
    history: [], observedUrls: [download, publisher, church, ...songs.flatMap(({ lyrics, score }) => [lyrics, score])],
    read: async (url) => url === dateSource ? devotionalPage : responses.get(url) ?? { status: "unsupported_source" },
    verifyScores: async () => assert.fail("A source page or PDF must not be sent to the image viewer"),
  });
  assert.deepEqual(plain(state.songs.map(({ lyrics, reference }) => [lyrics, reference.url, reference.type])), [
    [songs[0].lyrics, church, "source_page"], [songs[1].lyrics, publisher, "purchase_page"], [songs[2].lyrics, songs[2].score, "pdf"],
  ]);
  const { draft, result } = assemblePrayerResearch(specified, state);
  assert.equal(result, null);
  assert.equal(draft.issues.length, 3);
  assert.ok(!JSON.stringify(draft).includes("File/Download"));
  assert.equal(draft.entries[5].additionalSourceUrls[0], songs[2].score);
  assert.equal(JSON.stringify(draft).includes("duranno.com"), false);
  assert.deepEqual(plain(JSON.parse(prayerResourceSearchInput(specified, [], state)).songs.map(({ index, resources }) => [index, resources])),
    [[0, ["score"]], [1, ["score"]], [2, ["score"]]]);
});

test("ignores download routes, forced attachments and stale checkpoint links", async () => {
  for (const download of [
    "https://ujch.org/File/Download?paramFileU=157113#page=2",
    "https://example.org/File/Web%44ownload?file=sheet.pdf",
    "https://example.org/download.aspx?id=123",
    "https://example.org/score.pdf?download=1",
    "https://example.org/score.pdf?response-content-disposition=attachment%3Bfilename%3Dscore.pdf",
  ]) assert.equal(publicScoreReference(download), null, download);
  assert.equal(publicScoreReference("https://example.org/score.pdf#page=5").type, "pdf");

  const song = { title: "Fixture score", artist: "Example", lyrics: "https://music.bugs.co.kr/track/100", score: "https://example.org/score.pdf#page=5" };
  const requested = { ...input, beforeSongs: [song.title], afterSongs: [] };
  const download = "https://example.org/File/Download?id=32";
  const purchase = "https://example.org/store/fixture";
  const proposal = row(song, 0);
  proposal.scores.unshift({ sourceUrl: download, imageUrls: [] }, { sourceUrl: purchase, imageUrls: [] });
  const options = { history: [], observedUrls: [song.lyrics, song.score, download, purchase],
    read: async (url) => url === song.lyrics ? songPage(song) : { status: "unsupported_source" },
    verifyScores: async () => assert.fail("Reference links are not images"),
  };
  const state = await reviewPrayerResources(requested, { songs: [proposal], devotional: null }, options);
  assert.equal(state.songs[0].reference.url, song.score);
  state.songs[0].reference = { url: download, type: "source_page", label: "악보 원문" };
  assert.ok(!JSON.stringify(assemblePrayerResearch(requested, state).draft).includes(download));
  const resumed = await reviewPrayerResources(requested, { songs: [proposal], devotional: null }, { ...options, previous: state });
  assert.equal(resumed.songs[0].reference.url, song.score);
});

test("a resolved version is retained across a targeted retry; missing lyrics can use a verified alternate provider", async () => {
  const first = { title: "An English Hymn", artist: "Example Singers", lyrics: "https://music.bugs.co.kr/track/100", score: "https://example.com/scores/hymn" };
  const alternate = "https://www.melon.com/song/detail.htm?songId=222";
  const image = "https://example.com/scores/observed.png";
  const requested = { ...input, beforeSongs: ["An English Hymn / Example Singers"], afterSongs: [] };
  const seen = [first.lyrics, first.score, image, alternate];
  let visionCalls = 0;
  const options = {
    history: [], observedUrls: seen,
    read: async (url) => url === first.lyrics ? { status: "source_timeout" }
      : url === alternate ? songPage(first) : url === dateSource ? devotionalPage : { status: "unsupported_source" },
    verifyScores: async (scores) => { visionCalls += 1; assert.equal(scores[0].scoreImageUrl, image); return [true]; },
  };
  const initial = row(first, 0);
  initial.scores[0].imageUrls = [image];
  const state = await reviewPrayerResources(requested, { songs: [initial], devotional }, options);
  assert.equal(state.songs[0].lyricsFailure, "source_timeout");
  assert.equal(state.songs[0].images[0], image);
  assert.deepEqual(JSON.parse(prayerResourceSearchInput(requested, [], state)).songs[0].resources, ["lyrics"]);
  const retry = { ...row(first, 0), lyricsUrls: [alternate], scores: [] };
  const resumed = await reviewPrayerResources(requested, { songs: [retry], devotional: null }, { ...options, previous: state });
  assert.equal(visionCalls, 1);
  const { draft, result } = assemblePrayerResearch(requested, resumed);
  assert.equal(result.songs[0].lyricsUrl, alternate);
  assert.equal(result.songs[0].scoreImageUrl, image);
  assert.equal(result.songs[0].requestedTitle, requested.beforeSongs[0]);
  assert.equal(draft.issues.length, 0);
});

test("unverified tracks do not become lyrics, and true homonyms require an artist", async () => {
  const a = songs[1];
  const b = { ...a, artist: "하기오스", lyrics: "https://music.bugs.co.kr/track/90210" };
  const requested = { ...input, beforeSongs: [a.title], afterSongs: [] };
  const proposal = { ...row(a, 0), lyricsUrls: [a.lyrics, b.lyrics], scores: [] };
  const options = { observedUrls: [a.lyrics, b.lyrics], history: [], verifyScores: async () => [],
    read: async (url) => songPage(url === a.lyrics ? a : b) };
  const ambiguous = await reviewPrayerResources(requested, { songs: [proposal], devotional: null }, options);
  assert.equal(ambiguous.songs[0].lyricsFailure, "ambiguous_song");
  assert.equal(ambiguous.songs[0].lyrics, null);
  assert.equal(JSON.parse(prayerResourceSearchInput(requested, [], ambiguous)).songs.length, 0);
  const explicit = await reviewPrayerResources({ ...requested, beforeSongs: [a.title + " / " + b.artist] },
    { songs: [proposal], devotional: null }, options);
  assert.equal(explicit.songs[0].lyrics, b.lyrics);
  const noLyrics = await reviewPrayerResources(requested, { songs: [proposal], devotional: null },
    { ...options, read: async (url) => songPage(url === a.lyrics ? a : b, false) });
  assert.equal(noLyrics.songs[0].lyricsFailure, "lyrics_not_found");
});

test("known aliases load matching cached identities; unobserved or signed score images are excluded", async () => {
  const typo = { ...input, beforeSongs: ["주의 이름다움은 말로 다"], afterSongs: [] };
  assert.equal(prayerResearchHints(typo, [])[0].hints[0].title, "주의 아름다움은 말로 다");
  const fixture = { title: "Fixture hymn", artist: "Example singers", lyrics: "https://music.bugs.co.kr/track/99", score: "https://example.com/song" };
  const signed = "https://example.com/score.png?expires=123&signature=signed";
  const candidate = row(fixture, 0);
  candidate.scores[0].imageUrls = [signed];
  const result = await reviewPrayerResources({ ...input, beforeSongs: [fixture.title], afterSongs: [] }, { songs: [candidate], devotional: null }, {
    history: [], observedUrls: [fixture.lyrics, fixture.score, signed], read: async (url) => url === fixture.lyrics
      ? songPage(fixture) : { status: "unsupported_source" }, verifyScores: async () => assert.fail("Signed image must not be forwarded"),
  });
  assert.equal(result.songs[0].images.length, 0);
  assert.equal(result.songs[0].scoreFailure, "expired_asset_url");
  assert.equal(result.songs[0].reference.url, fixture.score);
  assert.equal(JSON.stringify(result).includes("signature"), false);
});

test("canonical source requests coalesce and retry only transient failures", async () => {
  let calls = 0;
  const read = createPrayerSourceReader(async () => {
    if (++calls === 1) return new Response("", { status: 503 });
    return new Response('<meta property="sc:track_title" content="정직한 예배"><meta property="sc:artist_nm" content="제이어스"><div class="lyricsContainer"><div class="lyrics">FIXTURE_PRIVATE_LYRICS</div></div>',
      { headers: { "content-type": "text/html" } });
  });
  const [a, b] = await Promise.all([read(songs[0].lyrics), read(songs[0].lyrics + "/?utm_source=fixture")]);
  assert.equal(calls, 2);
  assert.equal(a, b);
  assert.equal(a.lyricsPresent, true);
  assert.equal(JSON.stringify(a).includes("FIXTURE_PRIVATE_LYRICS"), false);
  let denied = 0;
  const deniedRead = createPrayerSourceReader(async () => { denied += 1; return new Response("", { status: 403 }); });
  assert.equal((await deniedRead(songs[0].lyrics)).httpStatus, 403);
  assert.equal(denied, 1);
});

test("draft publishing prompts for explicit confirmation before calling save", () => {
  const page = readFileSync(new URL("../src/components/prayer-meeting-page.tsx", import.meta.url), "utf8");
  assert.ok(page.indexOf('window.confirm(t("prayerPublishIncomplete"))') < page.indexOf("await savePrayerMeeting("));
  assert.match(page, /generationDraft && draftIssues.length && !window.confirm/);
});
