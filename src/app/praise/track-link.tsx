"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import type { ArtistVersion, ArtistIntent } from "@/lib/worship-artist-choices";
import type { WorshipSong } from "@/lib/worship-music";
import { worshipSongTitle } from "@/lib/worship-music";
import { referenceVideoId, songSearch, videoUrl } from "@/lib/praise-playlist";
import css from "./praise.module.css";

export function TrackLink({ song, choices, suggestion, onChange }: {
  song: WorshipSong; choices: ArtistVersion[]; suggestion?: ArtistVersion;
  onChange: (choice: WorshipSong["listen"], intent: ArtistIntent) => void;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [editingArtist, setEditingArtist] = useState(false);
  const choice = song.listen;
  const mode = !choice ? "auto" : "videoId" in choice ? "video" : choice.artist || editingArtist ? "artist" : "title";
  const artist = choice && "artist" in choice ? choice.artist : "";
  const video = choice && "videoId" in choice ? choice.videoId : "";
  const ref = referenceVideoId(song.referenceUrl);
  const shownVideo = mode === "auto" ? ref : video;
  const name = worshipSongTitle(song.title).trim();
  return <div className={css.choice}>
    <label>{t("praiseLink")}
      <select value={mode} onChange={e => {
        const value = e.target.value;
        setEditingArtist(value === "artist");
        onChange(value === "auto" ? undefined : value === "video" ? { videoId: ref || video }
          : { artist: "" }, value === "artist" ? "artist" : "fixed");
      }}>
        <option value="auto">{ko ? "자동" : "Automatic"}</option>
        <option value="title">{ko ? "곡명 + 찬양" : "Title + 찬양"}</option>
        <option value="artist">{ko ? "곡명 + 가수 + 찬양" : "Title + artist + 찬양"}</option>
        {(video || ref) && <option value="video">{ko ? "지정 영상" : "Selected video"}</option>}
      </select>
    </label>
    {suggestion && <small role="status">{ko ? "아카이브에서 불러옴" : "From archive"} · {suggestion.day}</small>}
    {!suggestion && (mode === "artist" || mode === "auto") && choices.length > 0 &&
      <div className={css.artists} role="group" aria-label={ko ? "아카이브 가수 선택" : "Choose an archived artist"}>
        <small>{ko ? "아카이브 가수" : "Artists in the archive"}</small>
        {choices.map(option => <button key={option.artist} type="button" aria-pressed={artist === option.artist}
          onClick={() => { setEditingArtist(false); onChange({ artist: option.artist }, "selected"); }}>
          <span>{option.artist}</span>
          <time dateTime={option.day}>{option.day}</time>
        </button>)}
      </div>}
    {mode === "artist" && <label>{ko ? "가수 또는 찬양팀" : "Artist or worship team"}
      <input required maxLength={80} pattern=".*\S.*" value={artist}
        onChange={e => { setEditingArtist(true); onChange({artist: e.target.value}, "manual"); }} />
    </label>}
    {mode === "auto" && <small role="status">{t(ref ? "praiseAutoReference" : "praiseAutoSearch")}</small>}
    {name && (mode !== "auto" || ref) && (mode !== "artist" || artist.trim()) && <a href={videoUrl(shownVideo) || songSearch(name,artist)} target="_blank" rel="noopener noreferrer">
      {shownVideo ? t("praiseCheckVideo") : [name,artist.trim(),"찬양"].filter(Boolean).join(" ")} ↗
    </a>}
    {ref && ref !== shownVideo && <button type="button" onClick={() => { setEditingArtist(false); onChange({videoId:ref}, "fixed"); }}>
      {ko ? "참고 영상을 성도용으로 지정" : "Use reference video for members"}
    </button>}
  </div>;
}
