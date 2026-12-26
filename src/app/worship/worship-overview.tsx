"use client";

import Link from "next/link";
import { ArrowRight, BookOpenText, CalendarDays, ChevronRight, ClipboardCheck, ClipboardList,
  HandHeart, Link2, Megaphone, Mic, Music2, Presentation, UsersRound, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { adsConfirmed, needsReview } from "@/lib/worship-materials";
import { labels, steps, type Week } from "@/lib/weekly-worship";
import { commonWorshipTasks, tasksForWorshipView, worshipTaskView, worshipTeamIds, worshipTeams,
  type WorshipTeam, type WorshipView } from "@/lib/worship-workspaces";
import css from "./worship.module.css";

const teamIcons: Record<WorshipTeam, LucideIcon> = {
  music: Music2, service: Presentation, welcome: HandHeart, groups: UsersRound, admin: ClipboardList,
};

type LinkProps = {
  hrefFor: (view?: WorshipView) => string;
  beforeNavigate: (event: { preventDefault: () => void }) => void;
};

export function WorshipOverview({ week, current, hrefFor, beforeNavigate }: LinkProps & { week: Week; current: string }) {
  const { t } = useLanguage();
  const awaitingAds = week.day === current && !adsConfirmed(week);
  const priority = steps.filter(key => {
    if (week.day > current && key === "ads") return false;
    return needsReview(week, key) || week.tasks[key]?.state === "review" ||
      (awaitingAds && (key === "ads" || (key === "adSlides" && !!week.materials)));
  });
  return <div className={css.overview}>
    <section className={`${css.workspaceSection} ${css.prioritySection}`}>
      <h2>{t("wwPriority")}</h2>
      {priority.length === 0 ? <p className={css.empty}>{t("wwPriorityEmpty")}</p> : priority.map(key => {
        const state = awaitingAds && key === "adSlides" ? "wwAdsWaiting" : "wwReview";
        const Icon = key === "ads" ? Megaphone : ClipboardCheck;
        return <Link key={key} href={hrefFor(worshipTaskView(key))} onNavigate={beforeNavigate} prefetch={false}
          className={css.workspaceLink}>
          <Icon size={18} aria-hidden />
          <span>{t(labels[key][0])}</span>
          <small className={css.attention}>{t(state)}</small>
          <ChevronRight size={16} aria-hidden />
        </Link>;
      })}
    </section>
    <section className={`${css.workspaceSection} ${css.teamsSection}`} id="worship-teams">
      <h2>{t("wwTeams")}</h2>
      {worshipTeamIds.map(id => {
        const team = worshipTeams[id];
        const Icon = teamIcons[id];
        const tasks = tasksForWorshipView(id);
        const done = tasks.filter(key => week.tasks[key]?.state === "done" && !needsReview(week, key)).length;
        return <Link key={id} href={hrefFor({ team: id })} onNavigate={beforeNavigate} prefetch={false}
          className={css.workspaceLink}>
          <Icon size={19} aria-hidden />
          <span className={css.detail}><strong>{t(team.title)}</strong><small>{t(team.description)}</small></span>
          {tasks.length > 0 ? <small data-team-complete={done === tasks.length}
            aria-label={`${t("wwDone")} ${done} / ${tasks.length}`}>{done} / {tasks.length}</small> : <span />}
          <ChevronRight size={16} aria-hidden />
        </Link>;
      })}
    </section>
    <section className={`${css.workspaceSection} ${css.commonSection}`}>
      <h2>{t("wwCommonResources")}</h2>
      <div className={css.commonLinks}>
        {commonWorshipTasks.map(key => {
          const Icon = key === "sermon" ? BookOpenText : Mic;
          return <Link key={key} href={hrefFor({ task: key })} onNavigate={beforeNavigate} prefetch={false}
            className={css.workspaceLink}>
            <Icon size={18} aria-hidden />
            <span>{t(key === "script" ? "wwScriptText" : labels[key][0])}</span>
            <ArrowRight size={15} aria-hidden />
          </Link>;
        })}
      </div>
    </section>
  </div>;
}

const teamShortcuts = {
  admin: [
    { path: "/calendar", label: "calendar", icon: CalendarDays },
    { path: "/links", label: "navImportantLinks", icon: Link2 },
  ],
  welcome: [
    { path: "/attendance", label: "wwWelcomeAttendance", icon: ClipboardCheck },
    { path: "/new-family", label: "newcomers", icon: HandHeart },
  ],
  groups: [
    { path: "/calendar", label: "calendar", icon: CalendarDays },
    { path: "/groups", label: "groups", icon: UsersRound },
    { path: "/attendance", label: "wwGroupAttendance", icon: ClipboardCheck },
  ],
} satisfies Record<string, { path: string; label: MessageKey; icon: LucideIcon }[]>;

export function WorshipTeamShortcuts({ team, shortcuts, preview = false, beforeNavigate }: {
  team: WorshipTeam;
  shortcuts: readonly string[];
  preview?: boolean;
  beforeNavigate?: LinkProps["beforeNavigate"];
}) {
  const { t } = useLanguage();
  if (team !== "welcome" && team !== "groups" && team !== "admin") return null;
  const links = teamShortcuts[team].filter(item => preview || shortcuts.includes(item.path));
  return <section className={css.workspaceSection}>
    <h2>{t("wwTeamResources")}</h2>
    {preview && <p className={css.empty}>{t("wwPreviewShortcut")}</p>}
    {!preview && links.length === 0 && <p className={css.empty}>{t("wwTeamNoLinks")}</p>}
    {links.map(({ path, label, icon: Icon }) => preview
      ? <div key={path} className={css.workspaceLink}><Icon size={18} aria-hidden /><span>{t(label)}</span></div>
      : <Link key={path} href={path} className={css.workspaceLink} prefetch={false} onNavigate={beforeNavigate}>
        <Icon size={18} aria-hidden /><span>{t(label)}</span><ArrowRight size={16} aria-hidden />
      </Link>)}
  </section>;
}
