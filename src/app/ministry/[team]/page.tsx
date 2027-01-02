import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { visibleWorshipTeams } from "@/lib/navigation";
import { getRenderNavigation, worshipTeamShortcutPaths } from "@/lib/supabase/render-navigation";
import { isSunday } from "@/lib/weekly-worship";
import { parseWorshipTeam, tasksForWorshipView, worshipHref, worshipTeams } from "@/lib/worship-workspaces";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { WorshipTeamShortcuts } from "../../worship/worship-overview";
import { readMinistryTeamRoster } from "@/lib/supabase/ministry-team-roster";
import { MinistryTeamRoster } from "../../worship/ministry-team-roster";
import { MusicTeamSpace } from "./music-team-space";
import css from "../../worship/worship.module.css";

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
      <MinistryTeamRoster names={await readMinistryTeamRoster(team)} />
    </div>
  </main>;
}
