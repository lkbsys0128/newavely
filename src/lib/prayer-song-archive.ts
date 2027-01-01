import { restoreScoreSource } from "./prayer-score-source";
import { prayerEntrySchema, serializePrayerEntry, type PrayerEntry } from "./prayer-meetings";
import { createPrayerGenerationDraft } from "./prayer-generation-draft";
import type { PrayerGenerationInput, PrayerReuse } from "./prayer-generation";

export type ArchivedSong = { date: string; entry: PrayerEntry };

export function selectedSongs(input: PrayerGenerationInput, picks: Record<"beforeSongs" | "afterSongs", (ArchivedSong | undefined)[]>) {
  const reuse: PrayerReuse = {};
  let position = 0;
  for (const group of ["beforeSongs", "afterSongs"] as const) {
    input[group].forEach((title, index) => {
      const pick = picks[group][index];
      if (pick?.entry.title === "찬양" && title === pick.entry.detail) {
        reuse[position] = { date: pick.date, entry: { ...pick.entry, title: "찬양" } };
      }
      position++;
    });
  }
  return reuse;
}

export function archiveKey(value: string) {
  return value.normalize("NFC").toLowerCase().replace(/\s+/g, "");
}

// Keep different arrangements separate, including page order and viewer overrides.
export function archivedSongs(meetings: { event_date: string; entries: unknown }[]) {
  const songs: ArchivedSong[] = [];
  const seen = new Set<string>();
  for (const meeting of meetings) {
    if (!Array.isArray(meeting.entries)) continue;
    for (const row of meeting.entries) {
      if (row?.title !== "찬양") continue;
      const parsed = prayerEntrySchema.safeParse(row);
      if (!parsed.success || !parsed.data.detail) continue;
      const entry = serializePrayerEntry(restoreScoreSource(parsed.data));
      const links = [entry.sourceUrl, ...entry.additionalSourceUrls ?? []].map(url =>
        url ? [url, entry.sourceLabels?.[url], entry.sourceModes?.[url]] : null);
      const key = JSON.stringify([archiveKey(entry.detail), links]);
      if (seen.has(key)) continue;
      seen.add(key);
      songs.push({ date: meeting.event_date, entry });
    }
  }
  return songs;
}

export function archiveDraft(input: PrayerGenerationInput, choices: (ArchivedSong | undefined)[]) {
  const draft = createPrayerGenerationDraft(input);
  let position = 0;
  const entries = draft.entries.map(entry => {
    if (entry.title !== "찬양") return entry;
    const selected = choices[position++]?.entry;
    return selected?.detail === entry.detail ? serializePrayerEntry(selected) : entry;
  });
  return { ...draft, entries, issues: [] };
}
