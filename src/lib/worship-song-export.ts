import { splitWorshipFlow, type WorshipPartLyrics } from "./worship-song-flow";

export type WorshipSongExport = { title: string; flow: string; partLyrics?: readonly WorshipPartLyrics[] | null };
export type WorshipSongExportList = { version: number; ready: boolean; songs: { title: string; downloadable: boolean }[] };

export function worshipSongTextFile(song: WorshipSongExport, index: number) {
  const lyrics = new Map(song.partLyrics?.map(part => [part.label, part.text]));
  const sections = splitWorshipFlow(song.flow).flatMap(label => {
    const text = lyrics.get(label)?.replace(/\r\n?/g, "\n").trim();
    return text ? [`[${label}]\n${text}`] : [];
  });
  if (!sections.length) return null;

  const title = Array.from(song.title, character => character < " " || character.charCodeAt(0) === 127 ? " " : character)
    .join("").replace(/[<>:"/\\|?*]/g, " ").replace(/\s+/g, " ")
    .trim().replace(/\.+$/, "").trimEnd();
  const position = String(index + 1).padStart(2, "0");
  return { filename: `${position}${title ? " - " + title : ""}.txt`, text: sections.join("\n\n") + "\n" };
}
