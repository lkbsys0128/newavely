import { emptyWorshipSong } from "./worship-music";
import { joinWorshipFlow, splitWorshipFlow } from "./worship-song-flow";
import type { WorshipArchiveVersion } from "./worship-song-archive";

export function archiveSongSearchKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

export function archiveSongParts(version: WorshipArchiveVersion) {
  return version.sourceTab === null ? splitWorshipFlow(version.flow) : version.flow.split("|").filter(Boolean);
}

export function songFromArchive(version: WorshipArchiveVersion) {
  const parts = archiveSongParts(version).flatMap(part => {
    if (version.sourceTab === null) return [part];
    const repeat = /^(.*?) ×([1-9][0-9]?)$/.exec(part);
    return repeat ? Array<string>(Number(repeat[2])).fill(repeat[1]) : [part];
  });
  const flow = joinWorshipFlow(parts);
  if (flow === null || version.musicalKey.length > 12) return null;
  const track = version.track;
  return { ...emptyWorshipSong(), title: version.title, key: version.musicalKey, flow,
    ...(track && { listen: track.videoId ? { videoId: track.videoId } : { artist: track.artist ?? "" } }) };

}
