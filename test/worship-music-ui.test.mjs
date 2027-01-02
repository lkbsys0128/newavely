import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day = "2026-12-27";
const Link = ({ children, href }) => createElement("a", { href }, children);
const load = appModuleLoader({ mocks: {
  "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key.startsWith("worshipMusicSongCount") ? "{count}곡" : key }) },
  "next/link": Link, "next/navigation": { useRouter: () => ({}) },
  "./actions": {}, "./music-actions": {},
  "./worship-task-status-form": {}, "./worship-overview": {},
  "./script-writer": {}, "./script-reader": {}, "./script-editor": {},
  "./script-publication": {}, "./worship-song-downloads": {}, "./duty-manager": {},
  "./worship-flow-editor": {},
  "@/lib/worship-mc": {}, "./worship-mc": {},
  "@/lib/announcements": {},
} });
const { WorshipBoard } = load("src/app/worship/worship-board.tsx");
const { WorshipMusicEditor } = load("src/app/worship/worship-music-editor.tsx");
const { worshipMusicText } = load("src/lib/worship-music-text.ts");
const song = {
  title: "Synthetic song", key: "G", flow: "Intro (4) → Verse 1 → Chorus",
  scoreUrl: "https://example.com/score", referenceUrl: "",
  partLyrics: [{ label: "Verse 1", text: "Synthetic lyric" }],
};
function plan(overrides = {}) {
  return { day, version: 1, ready: true, editable: true, songs: [song], memo: "", task: null, ...overrides };
}
function editor(overrides = {}) {
  return renderToStaticMarkup(createElement(WorshipMusicEditor, {
    initial: plan(overrides), onChange() {}, onSaved() {},
  }));
}
function board(overrides = {}) {
  return renderToStaticMarkup(createElement(WorshipBoard, {
    initial: { day, editor: false, tasks: {} }, team: "music", current: day,
    musicPlan: plan(), preview: [], previewParams: { view: "team" }, ...overrides,
  }));
}

test("music masthead matches team navigation without expanding access", () => {
  const admin = board();
  assert.match(admin, /<nav[^>]*>.*wwBackToBoard.*wwSwitchTeam.*<select/);
  assert.match(admin, /viewBox="0 0 250 136"/);
  assert.match(admin, /data-scene="music"/);
  assert.match(board({ team: "service", musicPlan: undefined }), /data-scene="service"/);
  assert.match(admin, /cueTitle/);
  assert.doesNotMatch(admin, /wwMusicTeamInfo|worship-song-files/);
  const scoped = board({ permittedTeams: ["music"] });
  assert.doesNotMatch(scoped, /wwBackToBoard|wwSwitchTeam|<select/);
  assert.match(scoped, /cueTitle/);
});

test("the music team setlist keeps editing available without legacy document controls", () => {
  const initial = { day, editor: false, tasks: {}, links: { music: "https://docs.google.com/document/d/example/edit" } };
  const markup = board({ initial });
  assert.doesNotMatch(markup, /docs\.google\.com|worshipMusicOriginal|musicDocSync/);
  assert.match(markup, /worshipMusicReopen/);
});

test("confirmed setlist keeps songs, keys, arrangements, lyrics and actions visible", () => {
  const markup = editor();
  assert.match(markup, /1곡/);
  assert.match(markup, /data-state="done".*wwSetlistConfirmed/);
  assert.match(markup, /worshipMusicReopen/);
  assert.match(markup, /aria-haspopup="dialog"[^>]*>.*share/);
  assert.match(markup, /<ol[^>]*>.*Synthetic song/);
  assert.match(markup, /Synthetic song/);
  assert.match(markup, /Key G/);
  assert.match(markup, /Verse 1/);
  assert.match(markup, /Synthetic lyric/);
  assert.match(markup, /href="https:\/\/example\.com\/score"/);
});

test("read mode and copy show a segue only between the selected songs", () => {
  const songs = [{ ...song, segue: true }, { ...song, title: "Next" }];
  const html = editor({ songs });
  assert.ok(html.indexOf("worshipSegue") > html.indexOf("Synthetic song"));
  assert.ok(html.indexOf("worshipSegue") < html.indexOf("Next"));
  assert.match(worshipMusicText(plan({ songs }), "ko"), /↓ 바로 이어서\n\n2\. Next/);
  assert.match(worshipMusicText(plan({ songs }), "en"), /↓ Play straight through\n\n2\. Next/);
  assert.doesNotMatch(worshipMusicText(plan({ songs: songs.slice(0,1) }), "ko"), /바로 이어서/);
});

test("draft, missing and read-only states retain their original meanings", () => {
  assert.match(editor({ ready: false }), /data-state="working".*wwSetlistDraft/);
  const empty = editor({ ready: false, version: 0, songs: [], editable: false });
  assert.match(empty, /0곡/);
  assert.match(empty, /data-state="todo".*wwSetlistMissing/);
  assert.match(empty, /worshipMusicEmpty/);
  assert.doesNotMatch(empty, /musicDocSync|worshipMusicEdit|worshipMusicReopen|worshipMusicCopy/);
  assert.match(editor({ editable: false }), /aria-label="share · worshipMusicTitle"/);
  assert.doesNotMatch(editor({ ready: false }), /page-share-trigger/);
  assert.doesNotMatch(editor({ editable: false }), /musicDocSync|worshipMusicReopen/);
});

test("share text follows the current order, preserves cues and omits lyrics, links and blank rows", () => {
  const blank = { ...song, title: " ", key: "", flow: "" };
  const songs = [
    { ...song, title: "첫 곡 ", key: " D → E ", flow: "Verse 1 -> Chorus → Chorus\r\nKEY UP → KEY UP" },
    blank,
    { ...blank, title: "묵상 연주" },
    { ...song, title: "설교 후 찬양: 첫 곡", referenceUrl: "https://example.com/reference" },
  ];
  assert.equal(worshipMusicText(plan({ songs, memo: "  리허설 10시\r\n마이크 확인  " }), "ko"),
    "[찬양 콘티] 2026년 12월 27일 주일\n\n1. 첫 곡 (D → E)\nVerse 1 → Chorus ×2 → KEY UP → KEY UP" +
    "\n\n2. 묵상 연주\n\n3. [결단 찬양] 첫 곡 (G)\nIntro (4) → Verse 1 → Chorus\n\n[리허설 메모]\n리허설 10시\n마이크 확인");
  assert.match(worshipMusicText(plan({ songs }), "en"), /3\. \[Song of Response\] 첫 곡 \(G\)/);
  assert.equal(worshipMusicText(plan({ songs: [blank], memo: " " }), "ko"), "");
  assert.equal(worshipMusicText(plan({ day: "2027-01-03", songs: [{ ...blank, key: "A" }], memo: "Sound check" }), "en"),
    "[Worship setlist] Sun, January 3, 2027\n\n1. Untitled (A)\n\n[Rehearsal notes]\nSound check");
});

test("an archived arrangement becomes a new draft song with repeat labels expanded in order", () => {
  const { archiveSongSearchKey, songFromArchive } = load("src/lib/worship-archive-setlist.ts");
  const version = {
    title: "Practice song", day, musicalKey: "D → E",
    flow: "Intro (4)|Verse 2|Chorus ×2|KEY UP|Half Chorus", sourceTab: "t.source",
  };
  assert.equal(archiveSongSearchKey(" Ｐractice  SONG "), "practicesong");
  const song = songFromArchive(version);
  assert.equal(song.title, "Practice song");
  assert.equal(song.key, "D → E");
  assert.equal(song.flow, "Intro (4) → Verse 2 → Chorus → Chorus → KEY UP → Half Chorus");
  assert.equal(song.referenceUrl, "");
  assert.equal(song.partLyrics, undefined);
  assert.equal(songFromArchive({ ...version, flow: "" }).flow, "");
  assert.equal(songFromArchive({ ...version, flow: "Chorus ×99" }), null);
  assert.equal(songFromArchive({ ...version, musicalKey: "A → B → C → D" }), null);
  const nativeSong = songFromArchive({ ...version, sourceTab: null,
    flow: "기도 | 쉼 → Verse 2→Chorus→Chorus", musicalKey: "D/F#" });
  assert.equal(nativeSong.key, "D/F#");
  assert.equal(nativeSong.flow, "기도 | 쉼 → Verse 2 → Chorus → Chorus");
});

test("archive file and pasted JSON use the same validated authenticated import", async () => {
  const calls = [];
  let user = { id: "test-admin" };
  const app = appModuleLoader({ globals: { Buffer, File }, mocks: {
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({
      user,
      supabase: { rpc: async (...args) => { calls.push(args); return { data: 1 }; } },
    }) },
  } });
  const { importWorshipSongArchive } = app("src/app/worship/song-archive/actions.ts");
  const versions = [{ title: "Practice", day, musicalKey: "G", flow: "Verse|Chorus ×2", sourceTab: "t.example" }];
  const text = JSON.stringify({ versions });
  const paste = new FormData();
  paste.set("archiveText", text);
  const upload = new FormData();
  upload.set("archive", new File([text], "archive.json"));
  assert.equal((await importWorshipSongArchive(paste)).added, 1);
  assert.equal((await importWorshipSongArchive(upload)).added, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], "import_worship_song_archive");
  assert.equal(JSON.stringify(calls[0]), JSON.stringify(calls[1]));
  const invalid = new FormData();
  invalid.set("archiveText", JSON.stringify({ versions: [{ ...versions[0], lyrics: "ignored input" }] }));
  assert.equal((await importWorshipSongArchive(invalid)).error, "worshipSongArchiveInvalid");
  user = null;
  assert.equal((await importWorshipSongArchive(paste)).error, "wwForbidden");
  assert.equal(calls.length, 2);
});
