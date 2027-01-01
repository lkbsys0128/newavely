import type { PrayerEntry } from "./prayer-meetings";

// The two archived links expired together. See docs/prayer-generation.md for the
// reviewed sources. Never guess an arrangement from a song title alone.
const sources = [
  { title: "정직한 예배", track: "32985502", asset: "btsKVRKQrno",
    label: "악보 원문 · 2쪽", url: "https://ujch.org/Board/Detail/76/157110" },
  { title: "더 원합니다", track: "4281843", asset: "btrd7UfJXOZ",
    label: "악보 PDF · 5쪽", url: "https://wonjufellowshipchurch.org/default/img/files/07-07-2024_WFC.pdf#page=5" },
];

export function restoreScoreSource(entry: PrayerEntry): PrayerEntry {
  if (entry.title !== "찬양" || entry.additionalSourceUrls?.length !== 1) return entry;
  const [image] = entry.additionalSourceUrls;
  if (entry.sourceModes?.[image] !== "image") return entry;
  const source = sources.find(({ title, track }) =>
    entry.detail === title && entry.sourceUrl === "https://music.bugs.co.kr/track/" + track);
  if (!source) return entry;
  let url: URL;
  try { url = new URL(image); } catch { return entry; }
  if (url.origin !== "https://blog.kakaocdn.net" || url.pathname.split("/")[3] !== source.asset
    || !url.searchParams.has("expires")) return entry;
  const sourceLabels = { ...entry.sourceLabels, [source.url]: source.label };
  const sourceModes = { ...entry.sourceModes, [source.url]: "external" as const };
  delete sourceLabels[image];
  delete sourceModes[image];
  return { ...entry, additionalSourceUrls: [source.url], sourceLabels, sourceModes };
}
