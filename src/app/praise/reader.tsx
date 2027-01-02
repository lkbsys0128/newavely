"use client";

import Link from "next/link";
import { PageShare } from "@/components/prayer-share";
import { TitleHelp } from "@/components/page-help-button";
import { ChevronRight, History, ListMusic, Search, SquarePlay } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { listUrl, trackUrl, type PraiseArchive } from "@/lib/praise-playlist";
import { worshipSongTitle } from "@/lib/worship-music";
import css from "./praise.module.css";

export function PraiseReader({ day, current, archive, cursor, filter = "", sample = false }: {
  filter?: string; day: string; current: string; archive: PraiseArchive | null; cursor: string | null; sample?: boolean;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const selected = archive?.selected;
  const tracks = selected?.tracks ?? [];
  const weeks = archive?.weeks.slice(0, 12) ?? [];
  const href = (date: string, before?: string | null) => (sample ? "/worship/preview/praise" : "/praise") +
    "?date=" + date + (before ? "&before=" + before : "");
  const format = (date: string) => new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US",
    { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" }).format(new Date(date + "T12:00:00Z"));
  const bySong = (name: string, before?: string) => href(day,before) +
    (name ? "&song=" + encodeURIComponent(name) : "") + "#playlist-archive";
  const listen = (url: string) => sample
    ? { "aria-disabled": true as const, title: ko ? "예시 화면" : "Sample only" }
    : { href: url, target: "_blank", rel: "noopener noreferrer" };
  const count = (n: number) => ko ? n + "곡" : n === 1 ? "1 song" : n + " songs";
  const period = (d: string) => d === current ? (ko ? "이번 주일" : "This Sunday")
    : d > current ? (ko ? "다음 주일" : "Next Sunday") : (ko ? "지난 주일" : "Past Sunday");
  return <div className={css.page}>
    <header className={css.top}>
      <h1>{t("praiseTitle")}<TitleHelp /></h1>
      {selected && !sample && <PageShare title={t("praiseTitle")} description={t("shareInternalLink")}
        buildLink={origin => new URL(href(day),origin).href} />}
      {day !== current && <Link prefetch={false} href={href(current)}>{ko ? "이번 주로" : "This week"}</Link>}
    </header>
    <div className={css.columns}>
      <section id="playlist-top" aria-labelledby="playlist-day">
        <div className={css.cover}>
          <span>{period(day)}{selected && "  ·  " + count(tracks.length)}</span>
          <h2 id="playlist-day"><time dateTime={day}>{format(day)}</time></h2>
          {selected?.listId && <a {...listen(listUrl(selected.listId))}>
            <ListMusic size={19} aria-hidden />{ko ? "YouTube에서 전체 듣기" : "Play all on YouTube"}</a>}
        </div>
        {!archive ? <p role="alert">{ko ? "목록을 불러오지 못했어요. 잠시 후 다시 열어 주세요." : "Could not load playlists. Please try again."}</p>
          : !selected ? <p className={css.empty}>{ko ? "아직 공개된 찬양 목록이 없어요." : "No playlist has been shared for this Sunday yet."}</p>
          : <ol className={css.tracks}>
            {tracks.map((track,i) => {
              const {title,videoId,artist} = track;
              const Icon = videoId ? SquarePlay : Search;
              const name = worshipSongTitle(title);
              return <li key={i}><a {...listen(trackUrl(track))}>
                <span className={css.number} aria-hidden>{String(i+1).padStart(2,"0")}</span>
                <span dir="auto">{name !== title && <small>{ko ? "설교 후 찬양" : "After the sermon"}</small>}{name}{artist && <small>{artist}</small>}</span>
                <span className={css.listen}><Icon size={18} aria-hidden/>{videoId ? "YouTube" : ko ? "검색" : "Search"}</span>
              </a>
              <Link className={css.history} prefetch={false} href={bySong(name)}
                aria-label={ko ? name + " 찬양한 주일 보기" : "Sundays with " + name}
                title={ko ? "이 곡을 부른 주일" : "Sundays with this song"}>
                <History size={18} aria-hidden />
              </Link></li>;
            })}
          </ol>}
      </section>
      {archive && <section className={css.archive} aria-labelledby="playlist-archive">
        <h2 id="playlist-archive">{filter ? (ko ? "‘" + filter + "’ · 주일 기록" : "Sundays with “" + filter + "”")
          : (ko ? "주일별 모아보기" : "Sunday archive")}</h2>
        {filter && <Link prefetch={false} href={bySong("")}>{ko ? "모든 주일 보기" : "All Sundays"}</Link>}
        {weeks.length === 0 && <p className={css.empty}>{ko ? "공개한 목록은 주일별로 이곳에 남아요." : "Shared playlists will appear here by date."}</p>}
        {weeks.map(week => <Link key={week.day} href={href(week.day,cursor) + (filter ? "&song=" + encodeURIComponent(filter) : "") + "#playlist-top"} prefetch={false}
          aria-current={day === week.day ? "page" : undefined}>
          <span><time dateTime={week.day}>{format(week.day)}</time>
            <small>{filter ? (ko ? "주일 플레이리스트" : "Sunday playlist") : worshipSongTitle(week.first)} · {count(week.count)}</small></span>
          {week.day === day ? <ListMusic size={19} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
        </Link>)}
        <div className={css.pages}>
          {cursor && <Link prefetch={false} href={bySong(filter)}>{ko ? "최신 목록" : "Latest"}</Link>}
          {archive.weeks.length > 12 && <Link prefetch={false} href={bySong(filter,weeks[11].day)}>{ko ? "이전 목록" : "Older playlists"}</Link>}
        </div>
      </section>}
    </div>
  </div>;
}
