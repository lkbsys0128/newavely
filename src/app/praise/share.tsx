"use client";

import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import { worshipSongTitle, type WorshipMusicPlan } from "@/lib/worship-music";
import { listUrl, memberVideoId, previousVideo, referenceVideoId, videoUrl, youtubeId } from "@/lib/praise-playlist";
import { loadPraiseEditor, sharePraisePlaylist } from "./actions";
import css from "./praise.module.css";

export function PraiseShare({ plan, sample }: { plan: WorshipMusicPlan; sample?: boolean }) {
  const ko = useLanguage().locale === "ko";
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [published, setPublished] = useState<{ edition: string; version: number } | null>(null);
  const [playlist, setPlaylist] = useState("");
  const [videos, setVideos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const failed = ko ? "목록을 불러오거나 변경하지 못했어요. 권한과 예배 날짜를 확인해 주세요." : "Could not load or change this playlist. Check your access and the service date.";
  async function load() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = sample ? { published: plan.ready ? {
        day: plan.day, edition: "sample", version: plan.version, listId: "",
        tracks: plan.songs.map(song => ({ title: song.title,
          videoId: memberVideoId(song) })),
      } : null, suggestions: [] } : await loadPraiseEditor(plan.day);
      if (!data) { setError(failed); return; }
      setPublished(data.published);
      setPlaylist(listUrl(data.published?.listId ?? ""));
      setVideos(plan.songs.map((song,i) => {
        if (data.published) return videoUrl(previousVideo(song.title,i,data.published,[]));
        const selected = memberVideoId(song);
        return videoUrl(song.listen || selected ? selected : previousVideo(song.title,i,null,data.suggestions));
      }));
      setLoaded(true);
    } catch { setError(failed); } finally { setBusy(false); }
  }
  function update(index: number, value: string) {
    setVideos(old => old.map((url,i) => index === i ? value : url));
    setNotice("");
  }
  const invalidList = !!playlist.trim() && !youtubeId(playlist, "list");
  const invalid = videos.map(url => !!url.trim() && !youtubeId(url,"video"));
  async function save(publish: boolean) {
    if (busy || !loaded || (publish && (!plan.ready || invalidList || invalid.some(Boolean)))) return;
    if (!publish && !window.confirm(ko ? "이 주일의 목록을 성도 화면에서 내릴까요?" : "Remove this Sunday’s playlist from member view?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = sample ? { edition: publish ? "demo" : null } : await sharePraisePlaylist({
        day: plan.day, version: plan.version, expected: published?.edition ?? null, publish,
        playlist: publish ? playlist : "", videos: publish ? videos : [],
      });
      if (result.error) {
        setError(result.error === "changed" ? (ko ? "콘티나 공개 목록이 변경됐어요. 새로고침 후 다시 확인해 주세요." : "The setlist or playlist changed. Reload and review it again.") : failed);
        return;
      }
      setPublished(result.edition ? { edition: result.edition, version: plan.version } : null);
      setNotice(sample ? (ko ? "미리보기에서만 변경했습니다." : "Preview only. Changes were not saved.")
        : publish ? (ko ? "성도에게 공개했습니다." : "Shared with members.") : (ko ? "공개를 취소했습니다." : "Playlist removed from member view."));
    } catch { setError(failed); } finally { setBusy(false); }
  }
  return <details className={css.share} onToggle={e => { if (e.currentTarget.open && !loaded) void load(); }}>
    <summary>{ko ? "성도용 찬양 플레이리스트" : "Playlist for members"}</summary>
    {busy && <p role="status">{ko ? "처리 중…" : "Working…"}</p>}
    {error && <p role="alert">{error}</p>}
    {!loaded && !busy && error && <button className="secondary-button" type="button" onClick={load}>{ko ? "다시 시도" : "Try again"}</button>}
    {loaded && <>
      <div className={css.row}>
        <strong>{plan.day} · {published ? (ko ? "공개 중" : "Shared") : (ko ? "미공개" : "Not shared")}</strong>
        {published && !sample && <Link prefetch={false} href={"/praise?date=" + plan.day}>{ko ? "성도 화면 보기" : "Member view"}</Link>}
      </div>
      {published && published.version !== plan.version && <p>{ko ? "이전 공개본이 유지되고 있어요. 다시 확정하면 교체됩니다." : "Members still see the previous version until you confirm again."}</p>}
      {!plan.ready ? <p>{ko ? "콘티를 확정하면 플레이리스트가 자동 공개돼요." : "Confirming the setlist automatically shares the playlist."}</p> : <>
        <p>{ko ? "영상 링크를 바꾸거나 전체 재생목록을 추가할 수 있어요. 비워 두면 콘티의 검색 방식을 사용해요."
          : "Change a video or add a playlist. Blank video fields use the setlist search settings."}</p>
        <form onSubmit={e => { e.preventDefault(); void save(true); }}>
          <label>{ko ? "주간 YouTube 재생목록 (선택)" : "YouTube playlist (optional)"}
            <input type="url" placeholder="https://www.youtube.com/playlist?list=…" disabled={busy} maxLength={2000}
              value={playlist} onChange={e => { setPlaylist(e.target.value); setNotice(""); }} aria-invalid={invalidList}/>
          </label>
          {invalidList && <span role="alert">{ko ? "재생목록의 공유 링크를 넣어 주세요." : "Enter a YouTube playlist URL."}</span>}
          {plan.songs.map((song,i) => {
            const artist = song.listen && "artist" in song.listen ? song.listen.artist : "";
            const ref = referenceVideoId(song.referenceUrl);
            const id = youtubeId(videos[i],"video");
            return <div key={i}>
              <label>{i+1}. {worshipSongTitle(song.title) !== song.title && !ko ? "After the sermon · " + worshipSongTitle(song.title) : song.title}
                <input type="url" placeholder="https://youtu.be/…" disabled={busy} value={videos[i]} maxLength={2000}
                  aria-invalid={invalid[i]} onChange={e => update(i,e.target.value)}/>
              </label>
              {!id && !invalid[i] && <small>{ko ? "검색" : "Search"} · {[worshipSongTitle(song.title),artist,"찬양"].filter(Boolean).join(" ")}</small>}
              {invalid[i] && <span role="alert">{ko ? "YouTube 영상 링크를 확인해 주세요." : "Check the YouTube video URL."}</span>}
              <div className={css.row}>
                {ref && !videos[i] && <button type="button" className={css.ref} disabled={busy}
                  onClick={() => update(i,videoUrl(ref))}>{ko ? "콘티 참고 영상 사용" : "Use reference video"}</button>}
                {id && <a href={videoUrl(id)} target="_blank" rel="noopener noreferrer">{ko ? "영상 확인 ↗" : "Check video ↗"}</a>}
              </div>
            </div>;
          })}
          <div className={css.actions}>
            <button className="primary-button" type="submit" disabled={busy || invalidList || invalid.some(Boolean)}>
              {published ? (ko ? "공개 목록 업데이트" : "Update playlist") : (ko ? "성도에게 공개" : "Share with members")}
            </button>
          </div>
        </form>
      </>}
      {published && <button className={css.ref} type="button" disabled={busy} onClick={() => save(false)}>{ko ? "공개 취소" : "Unpublish"}</button>}
      {notice && <p role="status">{notice}</p>}
    </>}
  </details>;
}
