import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowRight, Music2 } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { visibleWorshipTeams } from "@/lib/navigation";
import { getRenderNavigation, worshipTeamShortcutPaths } from "@/lib/supabase/render-navigation";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { cueHref, ministryTeamHref, parseWorshipTeam, tasksForWorshipView, worshipHref, worshipTeams } from "@/lib/worship-workspaces";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { archiveSongParts, archiveSongSearchKey } from "@/lib/worship-archive-setlist";
import { readWorshipMusicPlan } from "../../worship/music-actions";
import { readWorshipSongArchive } from "../../worship/song-archive/actions";
import { readDutyRoster } from "../../worship/duty-actions";
import { SongSequence, TrackTitle } from "../../worship/worship-sequence";
import { WorshipTeamShortcuts } from "../../worship/worship-overview";
import css from "../../worship/worship.module.css";
import { MusicTeamOperations, type MusicTeamView } from "./music-team-operations";

async function MusicTeamSpace({ day, view, query, limit, manager, status }: {
  day: string; view: string; query: string; limit: number; manager: boolean; status?: string;
}) {
  const current = upcomingSunday(seattleDate());
  const teamHref = ministryTeamHref("music", day);
  const archiveHref = teamHref + "&view=archive";
  const prepHref = worshipHref({ team: "music" }, day);
  const archive = view === "archive" ? await readWorshipSongArchive() : null;
  const [result, roster] = view !== "overview" ? [null, null] as const : await Promise.all([
    readWorshipMusicPlan(day), manager ? readDutyRoster() : null,
  ]);
  const plan = result && "plan" in result ? result.plan : null;
  const search = archiveSongSearchKey(query);
  const versions = archive && "versions" in archive ? archive.versions : [];
  const matching = versions.filter(version => archiveSongSearchKey(version.title).includes(search));
  const uniqueKeys = [...new Set(matching.map(version => version.songKey))];
  return <main className="main-content"><div className={`${css.board} ${css.ministryTeam}`}>
    <header>
      <small><LocalizedText id="navTeamPages" /></small>
      <h1><LocalizedText id="wwBand" /><TitleHelp /></h1>
      <p><LocalizedText id="wwMusicTeamInfo" /></p>
    </header>
    <nav className={css.workspaceNav} style={{ marginBlock: 20, display: "flex", flexWrap: "wrap", gap: 16 }}>
      <Link href={teamHref} prefetch={false} aria-current={view === "overview" ? "page" : undefined}><LocalizedText id="musicTeamOverview" /></Link>
      {([["rotation", "musicTeamRotation"], ["practice", "musicTeamPractice"], ["retrospective", "musicTeamRetrospective"]] as const).map(([tab, label]) => <Link key={tab}
        href={teamHref + "&view=" + tab} prefetch={false} aria-current={view === tab ? "page" : undefined}><LocalizedText id={label} /></Link>)}
      <Link href={archiveHref} prefetch={false} aria-current={view === "archive" ? "page" : undefined}><LocalizedText id="musicTeamArchive" /></Link>
      <Link href={prepHref} prefetch={false}><LocalizedText id="wwWeeklyPrep" /><ArrowRight size={16} aria-hidden /></Link>
    </nav>
    {view !== "overview" && view !== "archive" ? <MusicTeamOperations day={day} view={view as MusicTeamView} status={status} /> : view === "archive" ? <section className={css.report} aria-labelledby="music-archive-title">
      <h2 id="music-archive-title"><LocalizedText id="worshipSongArchiveFind" /></h2>
      {archive && "versions" in archive ? <>
        <form action="/ministry/music" method="get" style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: 10 }}>
          <input type="hidden" name="date" value={day} /><input type="hidden" name="view" value="archive" />
          <label style={{ flex: "1 1 12rem", display: "grid", gap: 6 }}><LocalizedText id="worshipSongArchiveSearch" /><input type="search" name="q" defaultValue={query} maxLength={120} /></label>
          <button className="secondary-button" type="submit"><LocalizedText id="dutySearch" /></button>
        </form>
        {uniqueKeys.length ? <ul>{uniqueKeys.slice(0, limit).map(key => {
          const arrangements = matching.filter(version => version.songKey === key);
          return <li key={key} style={{ display: "block" }}><details>
            <summary style={{ cursor: "pointer", paddingBlock: 10 }}><strong>{arrangements[0].title}</strong> · {arrangements.length}</summary>
            <ol style={{ paddingInlineStart: 20 }}>{arrangements.map((version, index) => <li key={index} style={{ display: "block" }}>
              <small><time dateTime={version.day}>{version.day}</time> {version.musicalKey && ` · Key ${version.musicalKey}`}</small>
              {version.flow ? <SongSequence parts={archiveSongParts(version)} /> : <p><LocalizedText id="worshipSongArchiveFlowMissing" /></p>}
            </li>)}</ol>
          </details></li>;
        })}</ul> : <p><LocalizedText id={versions.length ? "worshipSongArchiveNoResults" : "worshipSongArchiveEmpty"} /></p>}
        {uniqueKeys.length > limit && limit < 1000 && <Link href={archiveHref + "&q=" + encodeURIComponent(query) + "&limit=" + (limit + 20)} prefetch={false} className="secondary-button"><LocalizedText id="worshipSongArchiveMore" /></Link>}
      </> : <p role="alert"><LocalizedText id="worshipSongArchiveUnavailable" /></p>}
    </section> : <>
      <section className={css.report} aria-labelledby="team-week-title">
        <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 id="team-week-title"><LocalizedText id="worshipMusicTitle" /> · <time dateTime={day}>{day}</time></h2>
          <Link href={prepHref} prefetch={false}><LocalizedText id="wwOpenTask" /> <ArrowRight size={14} aria-hidden /></Link>
        </header>
        {plan ? <>
          <small><LocalizedText id={plan.ready ? "wwSetlistConfirmed" : plan.version ? "wwSetlistDraft" : "wwSetlistMissing"} /></small>
          {plan.songs.length ? <ul>{plan.songs.map((song, index) => <li key={index}><TrackTitle title={song.title} songKey={song.key} index={index} /></li>)}</ul> : <p><LocalizedText id="worshipMusicEmpty" /></p>}
          <Link className="secondary-button" href={cueHref(day)} prefetch={false}><LocalizedText id="cueTitle" /></Link>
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
      <section className={css.report} aria-labelledby="team-repertoire-title">
        <h2 id="team-repertoire-title"><Music2 size={18} aria-hidden /> <LocalizedText id="worshipSongArchiveFind" /></h2>
        <Link href={archiveHref} prefetch={false} className="secondary-button"><LocalizedText id="worshipSongArchiveSearch" /> <ArrowRight size={14} aria-hidden /></Link>
      </section>
    </>}
  </div></main>;
}

export default async function MinistryTeamPage({ params, searchParams }: {
  params: Promise<{ team: string }>; searchParams: Promise<{ date?: string | string[]; view?: string; q?: string; limit?: string; status?: string }>;
}) {
  const [{ team: rawTeam }, { date, view, q, limit, status }] = await Promise.all([params, searchParams]);
  const team = parseWorshipTeam(rawTeam);
  const day = typeof date === "string" && isSunday(date) ? date : undefined;
  if (!team) notFound();
  const navigation = await getRenderNavigation();
  const worship = navigation.items.find(item => item.href === "/worship");
  if (!visibleWorshipTeams(worship).includes(team)) redirect("/");
  if (team === "music") return <MusicTeamSpace day={day ?? upcomingSunday(seattleDate())} view={typeof view === "string" && ["archive", "rotation", "practice", "retrospective"].includes(view) ? view : "overview"}
    query={typeof q === "string" ? q.slice(0, 120) : ""} limit={Math.max(20, Math.min(1000, Math.floor(Number(limit) || 20)))}
    manager={navigation.role === "owner" || navigation.role === "admin"} status={typeof status === "string" ? status : undefined} />;
  if (tasksForWorshipView(team).length > 0) redirect(worshipHref({ team }, day));
  const { title, description } = worshipTeams[team];
  const shortcuts = worshipTeamShortcutPaths(team, navigation);
  return <main className="main-content">
    <div className={`${css.board} ${css.ministryTeam}`}>
      {worship && !worship.worshipTeams && <nav className={css.workspaceNav}>
        <Link href={worshipHref({}, day)} prefetch={false}><ArrowLeft size={16} aria-hidden />
          <LocalizedText id="wwBackToBoard" />
        </Link>
      </nav>}
      <header>
        <small><LocalizedText id="navMinistry" /></small>
        <h1><LocalizedText id={title} /><TitleHelp /></h1>
        <p><LocalizedText id={description} /></p>
      </header>
      <WorshipTeamShortcuts team={team} shortcuts={shortcuts} day={day} />
    </div>
  </main>;
}
