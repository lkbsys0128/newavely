import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { visibleWorshipTeams } from "@/lib/navigation";
import { getRenderNavigation, worshipTeamShortcutPaths } from "@/lib/supabase/render-navigation";
import { isSunday } from "@/lib/weekly-worship";
import { parseWorshipTeam, tasksForWorshipView, worshipHref, worshipTeams } from "@/lib/worship-workspaces";
import { WorshipTeamShortcuts } from "../../worship/worship-overview";
import css from "../../worship/worship.module.css";

export default async function MinistryTeamPage({ params, searchParams }: {
  params: Promise<{ team: string }>; searchParams: Promise<{ date?: string | string[] }>;
}) {
  const [{ team: rawTeam }, { date }] = await Promise.all([params, searchParams]);
  const team = parseWorshipTeam(rawTeam);
  const day = typeof date === "string" && isSunday(date) ? date : undefined;
  if (!team) notFound();

  const navigation = await getRenderNavigation();
  const worship = navigation.items.find(item => item.href === "/worship");
  if (!visibleWorshipTeams(worship).includes(team)) redirect("/");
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
