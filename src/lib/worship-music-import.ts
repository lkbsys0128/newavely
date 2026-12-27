import { emptyWorshipSong, worshipSongTitle, worshipSongLimit, type WorshipSong } from "./worship-music";
import { expandWorshipFlow, splitWorshipFlow, worshipPartLyricsLimit, worshipPartLyricsTextLimit } from "./worship-song-flow";

export type MusicImport = { songs: WorshipSong[]; review: number[]; leader?: string };
const identity = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const group = /^(?:Verse|Chorus|Pre[- ]?Chorus|Bridge|Intro|Interlude|Instrumental|Outro|Ending|Tag|Bis)(?:\s*\d+)?$/i;
const vocal = /^(?:Verse|Chorus|Pre-Chorus|Bridge|Tag|Bis)\b/i;

// Song titles may also be the first sung line. Require a heading boundary and
// a following section label, never search for arbitrary substrings in lyrics.
function lyricGroups(lines: string[], titles: Set<string>) {
  const result = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  let label = "";
  let body: string[] = [];
  function flush() {
    const text = body.join("\n").trim();
    body = [];
    if (!current || !label || !text || !vocal.test(label)) return;
    const previous = current.get(label);
    if (previous === undefined) current.set(label, text);
    else if (previous.replace(/\s/g,"") !== text.replace(/\s/g,"")) current.set(label, "");
  }
  for (const [i, line] of lines.entries()) {
    const key = identity(line);
    if (titles.has(key) && !lines[i-1] && group.test(lines[i+1] || lines[i+2] || "")) {
      flush();
      current = result.get(key) ?? new Map();
      result.set(key, current);
      label = "";
    } else if (group.test(line)) {
      flush();
      label = expandWorshipFlow(line)?.flow ?? "";
    } else if (/^\|.*\|$/.test(line)) break;
    else body.push(line);
  }
  flush();
  return result;
}

export function parseMusicDocument(text: string): MusicImport | null {
  if (!text || text.length > 200000 || text.includes("\0")) return null;
  const lines = text.split(/\r\n?|\n|\v/).map(s => s.trim());
  const start = lines.findIndex(s => /^\|?\s*송\s*폼\s*\|?$/.test(s));
  const end = lines.findIndex(s => /^\|?\s*가\s*사\s*\|?$/.test(s));
  if (start < 0 || (end >= 0 && end <= start)) return null;
  const entries: { title: string; chunks: string[] }[] = [];
  for (const line of lines.slice(start + 1, end < 0 ? undefined : end)) {
    if (!line) continue;
    const heading = /^(\d+)[.)]\s*(.+)$/.exec(line);
    if (heading) {
      const title = heading[2].trim();
      if (Number(heading[1]) !== entries.length + 1 || !worshipSongTitle(title) || title.length > 120) return null;
      entries.push({ title, chunks: [] });
    } else if (entries.length) entries[entries.length - 1].chunks.push(line);
    else return null;
  }
  if (!entries.length || entries.length > worshipSongLimit) return null;
  const groups = lyricGroups(end < 0 ? [] : lines.slice(end+1), new Set(entries.map(e => identity(worshipSongTitle(e.title)))));
  const songs: WorshipSong[] = [];
  const review: number[] = [];
  for (const [i, {title, chunks}] of entries.entries()) {
    const parsed = expandWorshipFlow(chunks.join(" "));
    if (!parsed) return null;
    const source = groups.get(identity(worshipSongTitle(title)));
    const labels = [...new Set(splitWorshipFlow(parsed.flow).filter(s => vocal.test(s)))];
    const partLyrics = labels.flatMap(label => {
      const text = source?.get(label);
      return text && text.length <= worshipPartLyricsTextLimit ? [{label, text}] : [];
    });
    if (partLyrics.length > worshipPartLyricsLimit) return null;
    if (parsed.unknown.length || labels.length !== partLyrics.length) review.push(i);
    songs.push({ ...emptyWorshipSong(), title, flow: parsed.flow, ...(partLyrics.length && {partLyrics}) });
  }
  const leader = lines.slice(0,start).find(line => /^인도\s*[:：]\s*\S.{0,59}$/.test(line));
  return { songs, review, ...(leader && {leader}) };
}

// Import to the editor only. Never infer a match by position or drop local-only songs.
export function mergeMusicImport(existing: WorshipSong[], incoming: WorshipSong[], replaceLyrics = false) {
  const unique = (songs: WorshipSong[]) => new Set(songs.map(s=>identity(s.title))).size === songs.length;
  if (!unique(existing) || !unique(incoming)) return null;
  const local = new Map(existing.map(s => [identity(s.title), s]));
  let conflicts = 0;
  const songs = incoming.map(song => {
    const key = identity(song.title);
    const saved = local.get(key);
    if (!saved) return song;
    local.delete(key);
    const lyrics = new Map(saved.partLyrics?.map(entry => [entry.label,entry.text]));
    for (const {label,text} of song.partLyrics ?? []) {
      const before = lyrics.get(label);
      if (before && before !== text) conflicts++;
      if (!before || replaceLyrics) lyrics.set(label,text);
    }
    return { ...saved, flow:song.flow, ...(lyrics.size && {partLyrics:Array.from(lyrics, ([label,text])=>({label,text}))}) };
  });
  songs.push(...local.values());
  if (songs.length > worshipSongLimit || songs.some(s=>(s.partLyrics?.length ?? 0)>worshipPartLyricsLimit)) return null;
  return {songs, conflicts, retained:local.size};
}
