import type { Bulletin } from "./bulletin";
import { bulletinSongs } from "./bulletin-week";
import { worshipSongTitle, type WorshipSong } from "./worship-music";

export type PraiseTrack = { title: string; videoId: string; artist?: string };
export type PraisePlaylist = {
  day: string; edition: string; version: number; listId: string; tracks: PraiseTrack[];
};
export type PraiseArchive = {
  selected: PraisePlaylist | null;
  weeks: { day: string; first: string; count: number }[];
};

// Persist only public YouTube IDs. Drop tracking, timestamps and share tokens.
export function youtubeId(input: string, kind: "video" | "list") {
  const value = input.trim();
  if (!value || value.length > 2000 || !/^https:\/\//i.test(value) || /[\s\\@]/.test(value)) return "";
  try {
    const url = new URL(value);
    const short = url.hostname === "youtu.be";
    if (url.port || (!short && !["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com"].includes(url.hostname))) return "";
    if (kind === "list") {
      const id = url.searchParams.get("list") ?? "";
      return /^[\w-]{10,100}$/.test(id) ? id : "";
    }
    const id = short ? url.pathname.slice(1) : url.pathname === "/watch" ? url.searchParams.get("v")
      : url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)\/?$/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : "";
  } catch { return ""; }
}

// Mirror app_private.praise_link_choice. Use the raw path and a single v
// parameter so URL normalization cannot turn an ambiguous reference into a share.
export function referenceVideoId(input: string) {
  const url = input.trim();
  if (url.length > 2000 || /[\s\\\p{Cc}]/u.test(url)) return "";
  const match = /^https:\/\/([A-Za-z0-9.-]+)(\/[^?#]*)(?:\?([^#]*))?(?:#.*)?$/.exec(url);
  if (!match) return "";
  const [, host, path, query = ""] = match;
  if (host.toLowerCase() === "youtu.be") return /^\/([\w-]{11})\/?$/.exec(path)?.[1] ?? "";
  if (!/^(?:(?:www|m|music)\.)?youtube\.com$/i.test(host)) return "";
  if (path !== "/watch") return /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/.exec(path)?.[1] ?? "";
  const videos = query.split("&").filter(param => param.startsWith("v="));
  return videos.length === 1 && /^v=[\w-]{11}$/.test(videos[0]) ? videos[0].slice(2) : "";
}

export function memberVideoId(song: WorshipSong) {
  if (song.listen) return "videoId" in song.listen ? song.listen.videoId : "";
  return referenceVideoId(song.referenceUrl);
}

export const videoUrl = (id: string) => id ? "https://www.youtube.com/watch?v=" + encodeURIComponent(id) : "";
export const listUrl = (id: string) => id ? "https://www.youtube.com/playlist?list=" + encodeURIComponent(id) : "";
export const songSearch = (title: string, artist?: string) => "https://www.youtube.com/results?" +
  new URLSearchParams({ search_query: [worshipSongTitle(title).trim(), artist?.trim(), "찬양"].filter(Boolean).join(" ") });
export const trackUrl = (track: PraiseTrack) => videoUrl(track.videoId) || songSearch(track.title, track.artist);

// A manual bulletin URL takes precedence. Match by title and service section, never by position.
export function linkedSongs(songs: ReturnType<typeof bulletinSongs>, tracks: PraiseTrack[] | undefined, response: boolean) {
  if (!tracks?.length) return songs;
  return songs.map(song => {
    if (!song.search) return song;
    const matches = tracks.filter(t => (worshipSongTitle(t.title) !== t.title) === response &&
      worshipSongTitle(t.title).trim() === song.title.trim());
    if (!matches.length || new Set(matches.map(trackUrl)).size !== 1) return song;
    return { ...song, href: trackUrl(matches[0]), search: !matches[0].videoId };
  });
}

// Only the already published snapshot of the same service can suggest links.
// A link on a multi-song row never gets assigned to any one song.
export function bulletinVideos(day: string, bulletin?: Bulletin | null) {
  if (!bulletin?.content || bulletin.event_date !== day || bulletin.published === false) return [];
  return bulletin.content.sections.filter(section => section.visible && section.title === "예배 순서")
    .flatMap(section => section.rows.flatMap(bulletinSongs))
    .flatMap(song => {
      const videoId = !song.search && youtubeId(song.href, "video");
      return videoId ? [{ title: song.title, videoId }] : [];
    });
}

export function previousVideo(title: string, index: number, published: PraisePlaylist | null, suggestions: PraiseTrack[]) {
  const track = published?.tracks[index];
  if (track?.title === title) return track.videoId;
  const matches = published?.tracks.filter(t => t.title === title) ?? [];
  if (matches.length) return matches.length === 1 ? matches[0].videoId : "";
  const same = suggestions.filter(t => t.title === worshipSongTitle(title));
  return same.length === 1 ? same[0].videoId : "";
}
