import { isResponseSongRow, isWorshipPraiseRow, safeBulletinUrl, type BulletinRow } from "./bulletin-content";
import { translatedBulletinRow } from "./bulletin-translation";
import { applicationQuestions } from "./sermon-applications";

// Callers select visible rows from the published bulletin. Never look up the
// team's setlist, reference recordings, private lyrics or presentation files.
export function hasBulletinSongs(row: BulletinRow) {
  return !!row.body.trim() && (isWorshipPraiseRow(row) || isResponseSongRow(row)
    || row.title.replace(/\s/g, "") === "파송찬양");
}

function songTitles(body: string) {
  return body.split(/[\r\n]+/).map(title => title.trim()).filter(Boolean);
}

function bulletinSongLink(value: string) {
  // Keep the HTTPS-only song policy. The bulletin validator also checks the
  // port range and credentials, but permits HTTP Bible links for other rows.
  if (!/^https:\/\/[A-Za-z0-9][A-Za-z0-9.-]*(?::\d+)?(?:[/?#]|$)/i.test(value) || /[\s\\]/.test(value)) return "";
  return safeBulletinUrl(value);
}

export function bulletinSongs(row: BulletinRow) {
  if (!hasBulletinSongs(row)) return [];
  // The bulletin handoff stores one title per line. A URL on a multi-song
  // row belongs to the whole row, so keep that link separate in the reader.
  const titles = songTitles(row.body);
  const english = translatedBulletinRow(row, "en").body;
  const translated = english === row.body ? [] : songTitles(english);
  const link = titles.length === 1 ? bulletinSongLink(row.url) : "";
  return titles.map((title, i) => ({
    title,
    ...(titles.length === translated.length ? { en: translated[i] } : {}),
    href: link || "https://www.youtube.com/results?" + new URLSearchParams({ search_query: title + " 찬양" }),
    search: !link,
  }));
}

export function bulletinApplications(row: BulletinRow) {
  return row.title.trim() === "적용하기" && row.body.trim()
    ? applicationQuestions(row.body, translatedBulletinRow(row, "en").body)
    : [];
}
