import { maxPrayerSongs, partialPrayerDraftSchema, prayerGenerationInputSchema } from "./prayer-generation";
import type { PrayerEntry } from "./prayer-meetings";

/** Restore a server-validated private draft, or fall back to the original song input. */
export function createPrayerGenerationDraft(input: unknown, savedDraft?: unknown): { eventDate: string; entries: PrayerEntry[] } {
  const parsed = prayerGenerationInputSchema.parse(input);
  const saved = partialPrayerDraftSchema.safeParse(savedDraft);
  if (saved.success && saved.data.eventDate === parsed.eventDate && saved.data.entries.length === parsed.beforeSongs.length + parsed.afterSongs.length + 4) return saved.data;
  const songs = [...parsed.beforeSongs, ...parsed.afterSongs].map((detail) => ({ title: "찬양", detail }));
  return { eventDate: parsed.eventDate, entries: [
    { title: "기도", detail: "시작기도" }, ...songs.slice(0, parsed.beforeSongs.length),
    { title: "기도", detail: "릴레이 기도\n마무리 기도" },
    { title: "묵상/나눔", detail: "" }, ...songs.slice(parsed.beforeSongs.length),
    { title: "기도", detail: "통성기도\n마무리 기도" },
  ] };
}

/** Take the original song order from either side of the devotional. */
export function prayerRegenerationSongs(entries: PrayerEntry[]) {
  const beforeSongs: string[] = [];
  const afterSongs: string[] = [];
  let group = beforeSongs;
  for (const entry of entries) {
    if (entry.title === "묵상/나눔") group = afterSongs;
    if (entry.title !== "찬양" || beforeSongs.length + afterSongs.length >= maxPrayerSongs) continue;
    const title = entry.detail.split(/\r?\n/, 1)[0].trim().slice(0, 120);
    if (title) group.push(title);
  }
  if (!beforeSongs.length && !afterSongs.length) beforeSongs.push("");
  return { beforeSongs, afterSongs };
}

function replaceSongRows(existing: PrayerEntry[], generated: PrayerEntry[], afterDevotional: boolean) {
  const lastSong = existing.findLastIndex((entry) => entry.title === "찬양");
  if (lastSong === -1) return afterDevotional ? [...generated, ...existing] : [...existing, ...generated];
  let songIndex = 0;
  return existing.flatMap((entry, index) => {
    if (entry.title !== "찬양") return [entry];
    const next = generated[songIndex++];
    const rows = next ? [next.detail === entry.detail && !next.sourceUrl && !next.additionalSourceUrls?.length ? entry : next] : [];
    if (index === lastSong) rows.push(...generated.slice(songIndex));
    return rows;
  });
}

/** Keep prayer assignments and custom rows while applying the new songs and devotional. */
export function mergePrayerRegenerationDraft(existing: PrayerEntry[], generated: PrayerEntry[]) {
  const boundary = existing.findIndex((entry) => entry.title === "묵상/나눔");
  const before = boundary < 0 ? existing : existing.slice(0, boundary);
  const after = boundary < 0 ? [] : existing.slice(boundary + 1);
  const generatedBoundary = generated.findIndex((entry) => entry.title === "묵상/나눔");
  const devotional = generated[generatedBoundary];
  return [
    ...replaceSongRows(before, generated.slice(0, generatedBoundary).filter((entry) => entry.title === "찬양"), false),
    devotional.detail || boundary < 0 ? devotional : existing[boundary],
    ...replaceSongRows(after, generated.slice(generatedBoundary + 1).filter((entry) => entry.title === "찬양"), true),
  ];
}
