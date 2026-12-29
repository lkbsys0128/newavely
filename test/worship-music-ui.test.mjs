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
  "./worship-music-import": {}, "./worship-flow-editor": {},
  "@/lib/worship-music-import": {}, "@/lib/worship-mc": {}, "./worship-mc": {},
  "@/lib/announcements": {},
} });
const { WorshipBoard } = load("src/app/worship/worship-board.tsx");
const { WorshipMusicEditor } = load("src/app/worship/worship-music-editor.tsx");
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
  assert.match(admin, /cueTitle/);
  assert.doesNotMatch(admin, /wwMusicTeamInfo|worship-song-files/);
  const scoped = board({ permittedTeams: ["music"] });
  assert.doesNotMatch(scoped, /wwBackToBoard|wwSwitchTeam|<select/);
  assert.match(scoped, /cueTitle/);
});

test("confirmed setlist keeps songs, keys, arrangements, lyrics and actions visible", () => {
  const markup = editor();
  assert.match(markup, /1곡/);
  assert.match(markup, /data-state="done".*wwSetlistConfirmed/);
  assert.match(markup, /musicDocSync/);
  assert.match(markup, /worshipMusicReopen/);
  assert.match(markup, /<ol[^>]*>.*Synthetic song/);
  assert.match(markup, /Synthetic song/);
  assert.match(markup, /Key G/);
  assert.match(markup, /Verse 1/);
  assert.match(markup, /Synthetic lyric/);
  assert.match(markup, /href="https:\/\/example\.com\/score"/);
});

test("draft, missing and read-only states retain their original meanings", () => {
  assert.match(editor({ ready: false }), /data-state="working".*wwSetlistDraft/);
  const empty = editor({ ready: false, version: 0, songs: [], editable: false });
  assert.match(empty, /0곡/);
  assert.match(empty, /data-state="todo".*wwSetlistMissing/);
  assert.match(empty, /worshipMusicEmpty/);
  assert.doesNotMatch(empty, /musicDocSync|worshipMusicEdit|worshipMusicReopen/);
  assert.doesNotMatch(editor({ editable: false }), /musicDocSync|worshipMusicReopen/);
});
