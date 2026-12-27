import assert from "node:assert/strict";
import test from "node:test";
import { load as parseHtml } from "cheerio";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const language = { useLanguage: () => ({ locale: "ko", t: key => key === "musicDocUnit" ? "마디" : key }) };
const load = appModuleLoader({ mocks: { "@/components/language-provider": language } });
const { worshipPartTone, groupWorshipParts, splitWorshipFlow } = load("src/lib/worship-song-flow.ts");
const { SongSequence, TrackTitle } = load("src/app/worship/worship-sequence.tsx");
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const song = {
  title: "설교 후 찬양: 테스트",
  flow: "Intro (8) → Verse 1 → Pre-Chorus → Chorus → Chorus → Hold (1) → KEY UP → Chorus 2 → Bridge",
  partLyrics: ["Verse 1", "Chorus", "Chorus 2", "Bridge"].map(label => ({ label, text: label === "Bridge" ? "  " : "private body" })),
};

test("arrangement distinguishes variants, counts and musical cues without changing input", () => {
  const parts = splitWorshipFlow(song.flow);
  assert.equal(parts.map(worshipPartTone).join(), "neutral,verse,pre,chorus,chorus,cue,cue,chorus,bridge");
  assert.equal(["V1", "PC", "C2", "B", "Custom"].map(worshipPartTone).join(), "verse,pre,chorus,bridge,neutral");
  const groups = groupWorshipParts([...parts, "Bridge 2", "Intro (4)", "Intro (4)"]);
  assert.equal(groups.filter(g => g.count > 1).length, 1);
  assert.equal(groups[4].label, "Hold (1)");
  const html = render(SongSequence, { parts });
  for (const value of ["8마디", "×2", "Chorus 2", "KEY UP", "1마디"]) assert.ok(html.includes(value));
  assert.equal(parts.join(" → "), song.flow);
  const title = render(TrackTitle, { title: song.title, index: 4 });
  assert.match(title, /05.*worshipMusicPostSermon.*테스트/);
});

test("arrangement and lyric order keep each decorative chevron with its preceding group", () => {
  for (const lyrics of [false, true]) {
    for (const parts of [[], ["Verse"], ["Verse", "Chorus", "Chorus", "Chorus 2"]]) {
      const $ = parseHtml(render(SongSequence, { parts, lyrics }));
      const rows = $("ol > li");
      const groups = groupWorshipParts(parts);
      assert.equal(rows.length, groups.length);
      rows.each((index, row) => {
        const marker = $(row).children("svg");
        assert.equal(marker.length, index < groups.length - 1 ? 1 : 0);
        if (marker.length) {
          assert.equal(marker.attr("aria-hidden"), "true");
          assert.ok(marker.prev().is("[data-tone]"));
        }
      });
    }
  }
});

test("lyric preview matches downloaded headings, returns no body and enforces the same version and permissions", async () => {
  const calls = [];
  let error;
  let user = null;
  const supabase = { rpc: async (name, args) => {
    calls.push({ name, ...args });
    return { data: song, error };
  } };
  const app = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user, supabase }) },
    "@/components/language-provider": language,
  } });
  const { readWorshipSongOrder, downloadWorshipSong } = app("src/app/worship/song-export-actions.ts");
  const { WorshipSongDownloads } = app("src/app/worship/worship-song-downloads.tsx");
  const day = "2026-12-27";
  const source = { version: 3, ready: true, songs: [{ title: song.title, downloadable: true }] };
  const initial = render(WorshipSongDownloads, { day, source });
  assert.match(initial, /aria-expanded="false"/);
  assert.doesNotMatch(initial, /Chorus|private body/);
  const read = () => readWorshipSongOrder(day, 0, 3);
  assert.equal((await read()).error, "wwForbidden");
  user = {};
  assert.equal((await readWorshipSongOrder(day, -1, 3)).error, "worshipMusicExportFailed");
  assert.equal(calls.length, 0);
  const result = await read();
  assert.deepEqual(calls, [{ name: "read_worship_song_exports", p_day: day, p_index: 0, p_version: 3 }]);
  assert.equal(JSON.stringify(result), JSON.stringify({ order: ["Verse 1", "Chorus", "Chorus", "Chorus 2"] }));
  const { file } = await downloadWorshipSong(day, 0, 3);
  assert.deepEqual([...file.text.matchAll(/^\[(.+)\]$/gm)].map(match => match[1]), [...result.order]);
  error = { code: "42501" };
  assert.equal((await read()).error, "wwForbidden");
  error = { code: "40001" };
  assert.equal((await read()).error, "worshipMusicExportChanged");
});
