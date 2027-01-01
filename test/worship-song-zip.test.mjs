import assert from "node:assert/strict";
import test from "node:test";
import { crc32 } from "node:zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day = "2026-12-27";
const song = {
  title: "예시 / 제목",
  flow: "Intro → Verse → Chorus → Verse",
  partLyrics: [
    { label: "Verse", text: "첫 줄\r\n둘째 줄" },
    { label: "Chorus", text: "반복 예시" },
    { label: "Unused", text: "private unused text" },
  ],
};

function fixture(user, rpc) {
  const load = appModuleLoader({ globals: { Blob, TextEncoder }, mocks: {
    "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user, supabase: { rpc } }) },
  } });
  return {
    ...load("src/app/worship/song-export-actions.ts"),
    ...load("src/lib/worship-song-zip.ts"),
    ...load("src/lib/worship-song-export.ts"),
    ...load("src/app/worship/worship-song-downloads.tsx"),
  };
}

// Check filenames and uncompressed bytes via the ZIP central directory, independently of the writer.
async function entries(blob) {
  assert.equal(blob.type, "application/zip");
  const bytes = Buffer.from(await blob.arrayBuffer());
  const result = [];
  let pos = bytes.readUInt32LE(bytes.length - 6);
  while (pos < bytes.length - 22) {
    assert.equal(bytes.readUInt32LE(pos), 0x02014b50);
    assert.equal(bytes.readUInt16LE(pos + 8), 0x800);
    assert.equal(bytes.readUInt16LE(pos + 10), 0);
    const length = bytes.readUInt16LE(pos + 28);
    const name = bytes.toString("utf8", pos + 46, pos + 46 + length);
    const start = bytes.readUInt32LE(pos + 42) + 30 + length;
    const text = bytes.subarray(start, start + bytes.readUInt32LE(pos + 24));
    assert.equal(crc32(text), bytes.readUInt32LE(pos + 16));
    result.push({ name, text: text.toString("utf8") });
    pos += 46 + length;
  }
  assert.equal(result.length, bytes.readUInt16LE(bytes.length - 12));
  return result;
}

test("ZIP retains setlist positions, duplicate titles, UTF-8 and the existing ProPresenter TXT format", async () => {
  const calls = [];
  const { downloadWorshipSongs, worshipSongZip, worshipSongTextFile } = fixture({}, async (name, args) => {
    calls.push({ name, ...args });
    return { data: song };
  });
  const result = await downloadWorshipSongs(day, [0, 2], 7);
  assert.deepEqual(calls, [0, 2].map(p_index => ({ name: "read_worship_song_exports", p_day: day, p_index, p_version: 7 })));
  assert.doesNotMatch(JSON.stringify(result), /Unused|private unused text/);
  assert.equal(result.songs[0].partLyrics.length, 2);
  const text = worshipSongTextFile(song, 0).text;
  assert.deepEqual(await entries(worshipSongZip(result.songs)), [
    { name: "01_예시 제목.txt", text }, { name: "03_예시 제목.txt", text },
  ]);
  const [long] = await entries(worshipSongZip([{ ...song, title: "한".repeat(120), index: 19 }]));
  assert.ok(Buffer.byteLength(long.name) <= 255);
  assert.match(long.name, /^20_한+\.txt$/);
  assert.equal(worshipSongZip([]), null);
  assert.equal(worshipSongZip([...result.songs, { ...song, index: 3, partLyrics: [] }]), null);
});

test("batch validates input and rejects unauthenticated, changed or failed exports without a partial download", async () => {
  let calls = 0;
  let code = "42501";
  const rpc = async (_, { p_index }) => {
    calls++;
    return p_index === 0 ? { data: song } : { error: { code } };
  };
  assert.equal((await fixture(null, rpc).downloadWorshipSongs(day, [0], 1)).error, "wwForbidden");
  const { downloadWorshipSongs } = fixture({}, rpc);
  for (const indices of [null, [], [0, 0], [1, 0], [1.5], [-1], [20], Array(21).fill(0)]) {
    assert.equal((await downloadWorshipSongs(day, indices, 1)).error, "worshipMusicExportFailed");
  }
  assert.equal((await downloadWorshipSongs("2026-12-28", [0], 1)).error, "worshipMusicExportFailed");
  assert.equal((await downloadWorshipSongs(day, [0], 0)).error, "worshipMusicExportFailed");
  assert.equal(calls, 0);
  for (const [value, error] of [["42501", "wwForbidden"], ["40001", "worshipMusicExportChanged"], ["other", "worshipMusicExportFailed"]]) {
    code = value;
    assert.deepEqual({ ...await downloadWorshipSongs(day, [0, 1], 1) }, { error });
  }
});

test("ZIP action appears only alongside downloadable TXT files and renders no lyric text initially", () => {
  const { WorshipSongDownloads } = fixture(null);
  const render = songs => renderToStaticMarkup(createElement(WorshipSongDownloads, {
    day, source: { version: 1, ready: true, songs }, previewSongs: [song],
  }));
  assert.doesNotMatch(render([]), /worshipMusicExportAll/);
  assert.doesNotMatch(render([{ title: "연주", downloadable: false }]), /worshipMusicExportAll/);
  const html = render([{ title: song.title, downloadable: true }]);
  assert.match(html, /worshipMusicExportAll/);
  assert.match(html, /worshipMusicExportDownload/);
  assert.doesNotMatch(html, /첫 줄|private unused text/);
});
