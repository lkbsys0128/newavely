import { storedZip } from "./stored-zip";
import { worshipSongTextFile, type WorshipSongExport } from "./worship-song-export";

// Reserve room for the extension on filesystems with a 255-byte component limit.
function entryName(filename: string, encoder: TextEncoder) {
  if (encoder.encode(filename).length <= 255) return filename;
  let name = "";
  for (const character of filename.slice(0, -4)) {
    if (encoder.encode(name + character).length > 251) break;
    name += character;
  }
  return name.trimEnd() + ".txt";
}

export function worshipSongZip(songs: readonly (WorshipSongExport & { index: number })[]) {
  const encoder = new TextEncoder();
  const entries = [];
  for (const song of songs) {
    const file = worshipSongTextFile(song, song.index, "_");
    // A listed song becoming unavailable must not produce a partial archive.
    if (!file) return null;
    entries.push({ name: entryName(file.filename, encoder), data: encoder.encode(file.text).buffer });
  }
  return entries.length ? storedZip(entries) : null;
}
