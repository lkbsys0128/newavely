import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, ListChecks, Megaphone, SquareCheck } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { visibleWorshipTeams } from "@/lib/navigation";
import { getRenderNavigation, worshipTeamShortcutPaths } from "@/lib/supabase/render-navigation";
import { isSunday, labels } from "@/lib/weekly-worship";
import { announcementWorkspaceHref } from "@/lib/announcements";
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

  const { title, description } = worshipTeams[team];
  const tasks = tasksForWorshipView(team);
  const shortcuts = worshipTeamShortcutPaths(team, navigation);

  return (
    <main className="main-content">
      <div className={`${css.board} ${css.ministryTeam}`}>
        <header>
          <small><LocalizedText id="navMinistry" /></small>
          <h1><LocalizedText id={title} /></h1>
          <p><LocalizedText id={description} /></p>
        </header>
        {!tasks.length && shortcuts.length > 0 && <WorshipTeamShortcuts team={team} shortcuts={shortcuts} day={day} />}
      <Link className={`${css.workspaceLink} ${css.ministryPrep}`} href={worshipHref({ team }, day)} prefetch={false}>
          <ListChecks size={20} aria-hidden="true" />
          <strong><LocalizedText id={team === "music" ? "worshipMusicTitle" : "wwWeeklyPrep"} /></strong>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
        {team === "service" && <Link className={css.workspaceLink}
          href={announcementWorkspaceHref(day)} prefetch={false}>
          <Megaphone size={18} aria-hidden="true" />
          <LocalizedText id="adsWorkspace" />
          <ArrowRight size={16} aria-hidden="true" />
        </Link>}
        {tasks.length > 0 && <section className={css.workspaceSection}>
          <h2><LocalizedText id="wwTeamTasks" /></h2>
          {tasks.map(task => (
            <Link key={task} className={css.workspaceLink} href={worshipHref({ team, task }, day)} prefetch={false}>
              <SquareCheck size={18} aria-hidden="true" />
              <LocalizedText id={labels[task][0]} />
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </section>}
      </div>
    </main>
  );
}
