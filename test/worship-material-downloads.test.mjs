import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const board = read("src/app/worship/worship-board.tsx");
const hub = read("src/app/worship/worship-material-downloads.tsx");
const studio = read("src/app/worship/announcements/slide-studio.tsx");

test("service downloads are grouped under one date-scoped heading; the existing song exporter is reused", () => {
  assert.match(board, /\{showMaterialDownloads && <WorshipMaterialDownloads week=\{week\}/);
  assert.match(board, /href="#worship-material-files"/);
  assert.doesNotMatch(board, /<WorshipSongDownloads/);
  assert.match(hub, /id="worship-material-files"/);
  assert.match(hub, /source=\{songExports\} previewSongs=\{previewSongs\} embedded/);
  assert.match(hub, /day=\{week.day\}/);
});

test("Drive sources are existing scoped folder links, never hash-as-file-id URLs", () => {
  assert.match(hub, /week.materials\?\.folder && week.links\?\.sermonSlides/);
  assert.match(hub, /week.materials\?\.folder && week.links\?\.adSlides/);
  assert.doesNotMatch(hub, /fetch\(|\.rpc\(|drive\.google\.com|window\.open\(/);
});

test("video is a gated export action, not an invented downloadable file", () => {
  assert.match(hub, /confirmed && videoHref && <Link/);
  assert.match(hub, /href=\{videoHref\} prefetch=\{false\}/);
  assert.match(hub, /worshipMaterialVideoLocal/);
  assert.match(studio, /id="slide-export"/);
  assert.match(studio, /id="pre-service-video-heading"/);
  assert.match(studio, /locked \|\| !approved \|\| checked !== slides.length/);
});

test("embedded song list is a separate disclosure, with ZIP accessible outside it", () => {
  const song = read("src/app/worship/worship-song-downloads.tsx");
  assert.match(song, /<details className=\{css.songDetails\}>/);
  assert.match(song, /worshipMaterialIndividualSongs/);
  assert.ok(song.indexOf("onClick={downloadAll}") < song.indexOf("<details className={css.songDetails}>"));
});

test("pending ads link to the existing prep row without duplicating the destination", () => {
  assert.match(board, /hasAdsReviewRow=\{directAds && !!adsPage && shownTasks.includes\("ads"\)\}/);
  assert.match(hub, /hasAdsReviewRow && !confirmed \? <a className=\{css.action\} href="#prep-ads"/);
  assert.doesNotMatch(hub, /href=\{adsHref\}/);
  assert.match(board, /showMaterialDownloads = service && \(!week.overviewTeams \|\| week.overviewTeams.includes\("service"\)\)/);
});
