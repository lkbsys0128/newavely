import { PreviewContext } from "@/components/preview-context";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { ArrowRight, Music2, ListMusic } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { shiftWeek } from "@/lib/weekly-worship";
import { cueHref, ministryTeamHref, worshipHref, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { archiveSongParts, archiveSongSearchKey } from "@/lib/worship-archive-setlist";
import { ArchiveLinks } from "../../worship/archive-links";
import { readWorshipMusicPlan } from "../../worship/music-actions";
import { readWorshipSongArchive } from "../../worship/song-archive/actions";
import { readDutyRoster } from "../../worship/duty-actions";
import { SongSequence, TrackTitle } from "../../worship/worship-sequence";
import css from "../../worship/worship.module.css";
import type { WorshipMusicPlan } from "@/lib/worship-music";
import styles from "./music-team.module.css";
import { readMinistryTeamRoster } from "@/lib/supabase/ministry-team-roster";
import { MinistryTeamRoster } from "../../worship/ministry-team-roster";
import { MusicTeamOperations, type MusicTeamView } from "./music-team-operations";

export async function MusicTeamSpace({ day, view, query, limit, manager, status, sample }: {
  day: string; view: string; query: string; limit: number; manager: boolean; status?: string;
  sample?: { plan: WorshipMusicPlan; params: WorshipPreviewParams };
}) {
  const current = upcomingSunday(seattleDate());
  const teamHref = sample ? worshipHref({team:"music"}, day, {...sample.params,view:"space"}) : ministryTeamHref("music", day);
  const tabHref = (tab: string) => teamHref + (sample ? "&tab=" : "&view=") + tab;
  const archiveHref = tabHref("archive");
  const prepHref = worshipHref({ team: "music" }, day, sample ? {...sample.params,view:"team"} : undefined);
  const archive = view !== "archive" ? null : sample ? {
    versions: sample.plan.songs.map(song => ({ title: song.title, songKey: song.title, day, flow: song.flow, musicalKey: song.key, sourceTab: null,
      track: {title:song.title,videoId:"",artist:"뉴웨이브"} })),
  } : await readWorshipSongArchive();
  const [result, roster] = view !== "overview" ? [null, null] as const : sample ? [{plan: sample.plan}, null] as const : await Promise.all([
    readWorshipMusicPlan(day), manager ? readDutyRoster() : null,
  ]);
  const plan = result && "plan" in result ? result.plan : null;
  const search = archiveSongSearchKey(query);
  const versions = archive && "versions" in archive ? archive.versions : [];
  const matching = versions.filter(version => archiveSongSearchKey(version.title).includes(search));
  const uniqueKeys = [...new Set(matching.map(version => version.songKey))];
  return <main className="main-content">{sample && <PreviewContext />}<div className={`${css.board} ${css.ministryTeam} ${styles.space}`}>
    <header className={styles.hero}>
      <div>
        <small><LocalizedText id="navTeamPages" /></small>
        <h1><LocalizedText id="wwBand" /><TitleHelp /></h1>
      </div>
      <Link href={prepHref} prefetch={false}><LocalizedText id="wwWeeklyPrep" /><ArrowRight size={16} aria-hidden /></Link>
    </header>
    <nav className={styles.tabs}>
      {([["overview", "musicTeamOverview"], ["rotation", "musicTeamRotation"], ["practice", "musicTeamPractice"], ["retrospective", "musicTeamRetrospective"]] as const).map(([tab, label]) => <Link key={tab}
        href={tab === "overview" ? teamHref : tabHref(tab)} prefetch={false} aria-current={view === tab ? "page" : undefined}><LocalizedText id={label} /></Link>)}
    </nav>
    {view !== "overview" && view !== "archive" ? <MusicTeamOperations day={day} view={view as MusicTeamView} status={status} sample={sample?.plan} prepHref={prepHref} /> : view === "archive" ? <section className={css.report} aria-labelledby="music-archive-title">
      <h2 id="music-archive-title"><LocalizedText id="worshipSongArchiveFind" /></h2>
      {archive && "versions" in archive ? <>
        <form action={sample ? "/worship/preview" : "/ministry/music"} method="get" style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: 10 }}>
          <input type="hidden" name="date" value={day} />{sample ? <>{Object.entries(sample.params).map(([k,v]) => <input key={k} type="hidden" name={k} value={v}/>)}<input type="hidden" name="team" value="music" /><input type="hidden" name="view" value="space" /><input type="hidden" name="tab" value="archive" /></> : <input type="hidden" name="view" value="archive" />}
          <label style={{ flex: "1 1 12rem", display: "grid", gap: 6 }}><LocalizedText id="worshipSongArchiveSearch" /><input type="search" name="q" defaultValue={query} maxLength={120} /></label>
          <button className="secondary-button" type="submit"><LocalizedText id="dutySearch" /></button>
        </form>
        {uniqueKeys.length ? <ul>{uniqueKeys.slice(0, limit).map(key => {
          const arrangements = matching.filter(version => version.songKey === key);
          return <li key={key} style={{ display: "block" }}><details>
            <summary style={{ cursor: "pointer", paddingBlock: 10 }}><strong>{arrangements[0].title}</strong> · {arrangements.length}</summary>
            <ol style={{ paddingInlineStart: 20 }}>{arrangements.map((version, index) => <li key={index} style={{ display: "block" }}>
              <small><time dateTime={version.day}>{version.day}</time> {version.musicalKey && ` · Key ${version.musicalKey}`}</small>
              <ArchiveLinks version={version} preview={!!sample} />
              {version.flow ? <SongSequence parts={archiveSongParts(version)} /> : <p><LocalizedText id="worshipSongArchiveFlowMissing" /></p>}
            </li>)}</ol>
          </details></li>;
        })}</ul> : <p><LocalizedText id={versions.length ? "worshipSongArchiveNoResults" : "worshipSongArchiveEmpty"} /></p>}
        {uniqueKeys.length > limit && limit < 1000 && <Link href={archiveHref + "&q=" + encodeURIComponent(query) + "&limit=" + (limit + 20)} prefetch={false} className="secondary-button"><LocalizedText id="worshipSongArchiveMore" /></Link>}
      </> : <p role="alert"><LocalizedText id="worshipSongArchiveUnavailable" /></p>}
    </section> : <>
      <section className={css.report} aria-labelledby="team-week-title">
        <header className={styles.week}>
          <h2 id="team-week-title"><LocalizedText id="worshipMusicTitle" /></h2>
          <time dateTime={day}>{day.replaceAll("-", ".")}</time>
          {plan && <small><LocalizedText id={plan.ready ? "wwSetlistConfirmed" : plan.version ? "wwSetlistDraft" : "wwSetlistMissing"} /></small>}
        </header>
        {plan ? <>
          {plan.songs.length ? <ul className={styles.tracks}>{plan.songs.map((song, index) => <li key={index}><TrackTitle title={song.title} songKey={song.key} index={index} /></li>)}</ul> : <p><LocalizedText id="worshipMusicEmpty" /></p>}

        </> : <p role="status"><LocalizedText id={result && "error" in result ? result.error : "wwUnavailable"} /></p>}
      </section>
      {manager && <section className={css.report} aria-labelledby="team-rotation-title">
        <h2 id="team-rotation-title"><LocalizedText id="dutyFuture" /></h2>
        {roster ? <ul>{Array.from({ length: 4 }, (_, index) => shiftWeek(current, index)).map(sunday => {
          const slot = roster.find(row => row.day === sunday && row.task === "music");
          return <li key={sunday}><time dateTime={sunday}>{sunday}</time><strong>{slot?.eligible ? slot.name : <LocalizedText id={slot ? "dutyInactive" : "dutyEmpty"} />}</strong></li>;
        })}</ul> : <p><LocalizedText id="wwUnavailable" /></p>}
        <Link href={worshipHref({}, current)} prefetch={false}><LocalizedText id="dutyTitle" /> <ArrowRight size={14} aria-hidden /></Link>
      </section>}
      <MinistryTeamRoster names={sample ? ["김예시", "박가명", "이가온", "최하람"] : await readMinistryTeamRoster("music")} />
      <div className={styles.shortcuts}>
        <Link href={archiveHref} prefetch={false}><Music2 size={18} aria-hidden /><LocalizedText id="musicTeamArchive" /><ArrowRight size={16} aria-hidden /></Link>
        <Link href={cueHref(day, sample?.params)} prefetch={false}><ListMusic size={18} aria-hidden /><LocalizedText id="cueTitle" /><ArrowRight size={16} aria-hidden /></Link>
      </div>
    </>}
  </div></main>;
}
