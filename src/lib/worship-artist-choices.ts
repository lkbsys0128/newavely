import { archiveSongSearchKey } from "./worship-archive-setlist";
import { worshipSongTitle, type WorshipSong } from "./worship-music";

export type ArtistVersion = { songKey: string; day: string; artist: string };
export type ArtistIndex = Map<string, ArtistVersion[]>;
export type ArtistIntent = "suggest" | "artist" | "selected" | "manual" | "fixed";
export type SongRow = { id: string; song: WorshipSong; intent?: ArtistIntent };

export function artistIndex(versions: ArtistVersion[]): ArtistIndex {
  const index: ArtistIndex = new Map();
  for (const version of versions) {
    const key = archiveSongSearchKey(version.songKey);
    if (!key || !version.artist.trim()) continue;
    const list = index.get(key) ?? [];
    list.push(version);
    index.set(key, list);
  }
  return index;
}

function songKey(title: string) {
  return archiveSongSearchKey(worshipSongTitle(title.trim()));
}

export function changeSongTitle(row: SongRow, title: string): SongRow {
  const song = { ...row.song, title };
  if (row.intent === "fixed" || row.intent === "manual" || songKey(row.song.title) === songKey(title))
    return { ...row, song };
  if (!row.intent && song.listen && ("videoId" in song.listen || !song.listen.artist))
    return { ...row, song };
  // Discard the old title's suggestion, never a manually entered name.
  const explicit = row.intent === "artist";
  song.listen = explicit ? { artist: "" } : undefined;
  return { ...row, song, intent: explicit ? "artist" : "suggest" };
}

// Resolve against the current title at render and save time. A delayed response
// cannot write to a removed row, replace a manual choice or use an older title.
export function resolveArtists(row: SongRow, index?: ArtistIndex) {
  const choices = index?.get(songKey(row.song.title)) ?? [];
  const suggestion = (row.intent === "suggest" || row.intent === "artist") && choices.length === 1
    ? choices[0] : undefined;
  const song = suggestion ? { ...row.song, listen: { artist: suggestion.artist } } : row.song;
  return { ...row, song, choices, suggestion };
}
