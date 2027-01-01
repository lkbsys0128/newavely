import { isResponseSongRow, isWorshipPraiseRow, type BulletinRow } from "./bulletin-content";
import { translatedBulletinRow } from "./bulletin-translation";
import { applicationQuestions } from "./sermon-applications";
import { worshipMusicLink } from "./worship-music";

// Callers select visible rows from the published bulletin. Never look up the
// team's setlist, reference recordings, private lyrics or presentation files.
export function hasBulletinSongs(row: BulletinRow) {
  return !!row.body.trim() && (isWorshipPraiseRow(row) || isResponseSongRow(row)
    || row.title.replace(/\s/g, "") === "파송찬양");
}

export function bulletinSongs(row: BulletinRow) {
  if (!hasBulletinSongs(row)) return [];
  // The bulletin handoff stores one title per line. A URL on a multi-song
  // row belongs to the whole row, so keep that link separate in the reader.
  const titles = row.body.split(/[\r\n]+/).map(title => title.trim()).filter(Boolean);
  const link = titles.length === 1 ? worshipMusicLink(row.url) : "";
  return titles.map(title => ({
    title,
    href: link || "https://www.youtube.com/results?" + new URLSearchParams({ search_query: title + " 찬양" }),
    search: !link,
  }));
}

export function bulletinApplications(row: BulletinRow) {
  return row.title.trim() === "적용하기" && row.body.trim()
    ? applicationQuestions(row.body, translatedBulletinRow(row, "en").body)
    : [];
}
