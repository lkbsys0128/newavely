import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { readMinistryTeamRoster } from "@/lib/supabase/ministry-team-roster";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
import { isSunday } from "@/lib/weekly-worship";
import { canOpenWorshipTask, ministryTeamHref, parseWorshipTask, tasksForWorshipView, worshipTeamHomeHref, worshipHref, type WorshipTeam } from "@/lib/worship-workspaces";
import { worshipDiagnostics } from "@/lib/worship-diagnostics";
import { readWorshipTeamWeek, worshipAction } from "./actions";
import { SourceReport } from "./source-report";
import { readWorshipMusicPlan } from "./music-actions";
import { readWorshipSongExportList } from "./song-export-actions";
import { readDuty, readDutyRoster } from "./duty-actions";
import { McTips } from "./mc-tips";
import { mcTipsAction } from "./mc-tip-actions";
import { DutyReader } from "./duty-reader";
import { canUseSlidePreview } from "./announcements/slide-access";
import { readPrepPrayer } from "./prayer-actions";
import { adsConfirmed } from "@/lib/worship-materials";
import { readMaterialFiles } from "./material-files";
import { WorshipBoard } from "./worship-board";
import { SharedWorshipDashboard, readSharedWorshipDashboard } from "./shared-worship-dashboard";

export type WorshipParams = { prayer?: string; date?: string; diagnose?: string; task?: string; reading?: string };

export async function WorshipWorkspace({ params, team }: { params: WorshipParams; team?: WorshipTeam }) {
  const { date, diagnose } = params;
  const task = parseWorshipTask(params.task, team);
  const requested = !team && diagnose === "1";
  if (params.task !== undefined && !task) notFound();
  if (requested && (typeof date !== "string" || !isSunday(date))) notFound();
  const current = upcomingSunday(seattleDate());
  const day = typeof date === "string" && isSunday(date) ? date : current;
  const tips = async () => task === "script" && day === current
    ? <McTips key={day} day={day} initial={await mcTipsAction(day, {action:"read"})} /> : null;
  // Historical scripts and finalized source tasks retain their isolated readers.
  if (task && !requested && ((task === "script" && (day < current || params.reading === "1")) ||
      task === "ads" || task === "bulletin")) {
    const item = (await getRenderNavigation()).items.find(i => i.href === "/worship");
    if (item?.duties && !(team && item.worshipTeams?.includes(team))) {
      const entry = await readDuty({ task, day });
      if (entry) return <main className="main-content"><DutyReader initial={entry} tips={await tips()} /></main>;
    }
  }
  let result = await worshipAction({ day });
  let permittedTeams: WorshipTeam[] | undefined;
  if ("error" in result && result.error === "wwForbidden" && !requested) {
    const access = await myWorshipAccess();
    const assigned = access?.teams;
    const first = access?.duties[0];
    if (!team && !task && first && first.day !== day && !access?.shared && !assigned?.some(t => t === "service" || t === "music"))
      redirect(worshipHref({}, first.day));
    if (task && access?.duties.some(d => d.task === task && d.day === day)) {
      const entry = await readDuty({ task, day });
      if (entry) return <main className="main-content"><DutyReader initial={entry} tips={await tips()} /></main>;
    }
    if (task && !team) redirect("/");
    if (team && assigned?.includes(team)) {
      permittedTeams = assigned;
      result = await readWorshipTeamWeek(day, team);
    } else if (!team && !task && access?.shared) {
      if (day !== current) redirect("/worship");
      const shared = await readSharedWorshipDashboard();
      if (shared === "forbidden") redirect("/");
      return <main className="main-content">{shared === "error" ? <LocalizedText id="wwError" />
        : <SharedWorshipDashboard data={shared} teams={assigned ?? []} />}</main>;
    } else if (!team && assigned?.[0]) {
      redirect(worshipTeamHomeHref(assigned[0], day));
    }
  }
  if ("error" in result) {
    if (result.error === "wwForbidden") redirect("/");
    if (result.error === "wwLocked" && params.prayer === "1") {
      return <main className="main-content"><p><LocalizedText id="prayerLocked" /></p>
        <Link href="/worship" prefetch={false}><LocalizedText id="wwBackToBoard" /></Link></main>;
    }
    if (result.error === "wwLocked") redirect(worshipHref({ team, task }, current));
    return <main className="main-content"><LocalizedText id="wwError" /></main>;
  }
  if (team && tasksForWorshipView(team).length === 0) redirect(ministryTeamHref(team, day));
  if (result.week.overviewTeams && (task ? !canOpenWorshipTask(result.week, task)
    : team && !result.week.overviewTeams.includes(team))) redirect(worshipHref({}, day));
  const diagnostics = permittedTeams ? null
    : await worshipDiagnostics(day, result.week.editor || !!result.week.canManageOpening, requested);
  if (requested) {
    if (!diagnostics?.report) notFound();
    return <main className="main-content"><SourceReport day={day} report={diagnostics.report} /></main>;
  }
  const roster = !task && !team && result.week.canManageOpening && day >= current ? await readDutyRoster() : undefined;
  const navigation = (!task && !team) || team === "service" ? await getRenderNavigation() : null;
  // Match the announcement read policy for navigation. The destination still enforces its RPC policy.
  const canOpenAds = Boolean(navigation?.role && (
    ["owner", "admin", "leader"].includes(navigation.role) ||
    navigation.access.includes("pastoral") || navigation.access.includes("ministryLead") ||
    (permittedTeams ?? (await myWorshipAccess())?.teams)?.includes("service")
  ));
  const manager = navigation?.role === "owner" || navigation?.role === "admin";
  const canEditBulletin = Boolean(day >= current && result.week.canBulletin &&
    (manager || navigation?.access.includes("bulletin")));
  const canSyncBulletin = team === "service" && canEditBulletin;
  const slidePreview = team === "service" && await canUseSlidePreview();
  const [prayer, music, songExports, tipSection, teamRoster, materialFiles] = await Promise.all([
    canEditBulletin && !team ? readPrepPrayer(day) : null,
    team === "music" ? readWorshipMusicPlan(day) : null,
    team === "service" && (!result.week.overviewTeams || result.week.overviewTeams.includes("service"))
      ? readWorshipSongExportList(day) : null,
    tips(),
    team && !task ? readMinistryTeamRoster(team) : undefined,
    team === "service" && (!result.week.overviewTeams || result.week.overviewTeams.includes("service"))
      ? readMaterialFiles(day, adsConfirmed(result.week), slidePreview && canOpenAds) : undefined,
  ]);
  return <main className="main-content">
    <WorshipBoard key={`${day}:${team ?? ""}:${task ?? ""}`} initial={result.week} current={current} roster={roster} tips={tipSection}
      team={team} task={task} teamRoster={teamRoster} musicPlan={music && "plan" in music ? music.plan : undefined} songExports={songExports ?? undefined}
      slidePreview={slidePreview} materialFiles={materialFiles}
      prayer={canEditBulletin ? { initial: prayer, canPublish: manager || !!navigation?.access.includes("publish") } : undefined}
      canSyncBulletin={canSyncBulletin} canOpenAds={canOpenAds} permittedTeams={permittedTeams} canDiagnose={!!diagnostics} />
  </main>;
}
