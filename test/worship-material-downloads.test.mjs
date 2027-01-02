import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const board = read("src/app/worship/worship-board.tsx");
const hub = read("src/app/worship/worship-material-downloads.tsx");
const files = read("src/app/worship/material-files.ts");
const direct = read("src/app/worship/announcements/material-export.tsx");
const studio = read("src/app/worship/announcements/slide-studio.tsx");

test("service downloads are grouped under one date-scoped heading; the existing song exporter is reused", () => {
  assert.match(board, /\{showMaterialDownloads && <WorshipMaterialDownloads week=\{week\}/);
  assert.match(board, /href="#worship-material-files"/);
  assert.doesNotMatch(board, /<WorshipSongDownloads/);
  assert.match(hub, /id="worship-material-files"/);
  assert.match(hub, /source=\{songExports\} previewSongs=\{previewSongs\} embedded/);
  assert.match(hub, /day=\{week.day\}/);
});

test("sermon original is independent of Drive slide upload, scoped to exact day and manuscript", () => {
  assert.match(files, /rpc\("list_sermon_pdfs"\)/);
  assert.match(files, /\.eq\("day", day\)\.eq\("kind", "manuscript"\)/);
  assert.match(hub, /downloadOriginal\(sermon, "manuscript", week.day\)/);
  assert.doesNotMatch(hub, /worshipSlideFile\(week, "sermonSlides"\)/);
  assert.match(hub, /files\?\.sermonFailed/);
  assert.match(hub, /week.materials\?\.folder && week.links\?\.adSlides/);
});

test("direct exports use the final archived current revision, not draft rendering or a fake file URL", () => {
  assert.match(files, /listTeamProjects\(day, source.revision\)/);
  assert.match(hub, /confirmed && Boolean\(files\?\.deck\)/);
  assert.match(hub, /onClick=\{\(\) => get\("png"\)\}/);
  assert.match(hub, /onClick=\{\(\) => get\("mp4"\)\}/);
  assert.match(direct, /loadTeamFile\(day, revision, copy\)/);
  assert.match(direct, /source.revision !== revision/);
  assert.match(direct, /readProject\(/);
  assert.match(direct, /storedZip\(files\)/);
  assert.match(direct, /makePreServiceVideo\(/);
  assert.ok(direct.indexOf("await checkSlideApproval(day, revision)") < direct.indexOf("link.click()"));
  assert.match(hub, /href=\{videoHref\} className=\{css.action\}/);
  assert.match(studio, /id="slide-export"/);
  assert.match(studio, /id="pre-service-video-heading"/);
  assert.match(studio, /locked \|\| !approved \|\| checked !== slides.length/);
});

test("studio stays within the sermon slide task; prayer shortcut is removed", () => {
  assert.match(board, /key === "sermonSlides" && studioHref && <Link/);
  assert.doesNotMatch(board, /<PrayerPrepLink/);
  assert.doesNotMatch(board, /className=\{css.studioLink\}/);
  assert.match(hub, /data-ready=\{ready\}/);
});

test("embedded song list is a separate disclosure, with ZIP accessible outside it", () => {
  const song = read("src/app/worship/worship-song-downloads.tsx");
  assert.match(song, /<details className=\{css.songDetails\}>/);
  assert.match(song, /worshipMaterialIndividualSongs/);
  assert.match(song, /data-ready=\{source.ready && indices.length > 0\}/);
  assert.ok(song.indexOf("onClick={downloadAll}") < song.indexOf("<details className={css.songDetails}>"));
});

test("pending ads link to the existing prep row without duplicating the destination", () => {
  assert.match(board, /hasAdsReviewRow=\{directAds && !!adsPage && shownTasks.includes\("ads"\)\}/);
  assert.match(hub, /hasAdsReviewRow && !confirmed \? <a className=\{css.action\} href="#prep-ads"/);
  assert.doesNotMatch(hub, /href=\{adsHref\}/);
  assert.match(board, /showMaterialDownloads = service && \(!week.overviewTeams \|\| week.overviewTeams.includes\("service"\)\)/);
});
