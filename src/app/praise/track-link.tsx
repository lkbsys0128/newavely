"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import type { WorshipSong } from "@/lib/worship-music";
import { worshipSongTitle } from "@/lib/worship-music";
import { songSearch, videoUrl, youtubeId } from "@/lib/praise-playlist";
import css from "./praise.module.css";

export function TrackLink({ song, onChange }: {
  song: WorshipSong; onChange: (choice: WorshipSong["listen"]) => void;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [editingArtist, setEditingArtist] = useState(false);
  const choice = song.listen;
  const mode = !choice ? "auto" : "videoId" in choice ? "video" : choice.artist || editingArtist ? "artist" : "title";
  const artist = choice && "artist" in choice ? choice.artist : "";
  const video = choice && "videoId" in choice ? choice.videoId : "";
  const ref = youtubeId(song.referenceUrl, "video");
  const name = worshipSongTitle(song.title).trim();
  return <div className={css.choice}>
    <label>{t("praiseLink")}
      <select value={mode} onChange={e => {
        const value = e.target.value;
        setEditingArtist(value === "artist");
        onChange(value === "auto" ? undefined : value === "video" ? { videoId: ref || video }
          : { artist: "" });
      }}>
        <option value="auto">{ko ? "자동" : "Automatic"}</option>
        <option value="title">{ko ? "곡명 + 찬양" : "Title + 찬양"}</option>
        <option value="artist">{ko ? "곡명 + 가수 + 찬양" : "Title + artist + 찬양"}</option>
        {(video || ref) && <option value="video">{ko ? "지정 영상" : "Selected video"}</option>}
      </select>
    </label>
    {mode === "artist" && <label>{ko ? "가수 또는 찬양팀" : "Artist or worship team"}
      <input required maxLength={80} pattern=".*\S.*" value={artist}
        onChange={e => { setEditingArtist(true); onChange({artist: e.target.value}); }} />
    </label>}
    {mode === "auto" && <small>{ko ? "지난 공개 영상이 없으면 곡명으로 검색해요." : "Uses a previously shared video or searches by title."}</small>}
    {name && mode !== "auto" && <a href={videoUrl(video) || songSearch(name,artist)} target="_blank" rel="noopener noreferrer">
      {video ? (ko ? "지정 영상 확인" : "Check video") : [name,artist.trim(),"찬양"].filter(Boolean).join(" ")} ↗
    </a>}
    {ref && ref !== video && <button type="button" onClick={() => onChange({videoId:ref})}>
      {ko ? "참고 영상을 성도용으로 지정" : "Use reference video for members"}
    </button>}
  </div>;
}
