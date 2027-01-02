"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, ChevronRight, ClipboardCheck, ClipboardList,
  HandHeart, Link2, Music2, Presentation, UsersRound, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { adsConfirmed } from "@/lib/worship-materials";
import { isSunday, labels, steps, type Step, type Week } from "@/lib/weekly-worship";
import { nextWorshipTask, worshipTaskProgress, worshipTaskStatus } from "@/lib/worship-progress";
import { canOpenWorshipTask, tasksForWorshipView, worshipTeamIds, worshipTeams,
  type WorshipTeam, type WorshipView } from "@/lib/worship-workspaces";
import css from "./worship.module.css";
import { TaskSegments, TaskStatus } from "./task-progress";

const teamIcons: Record<WorshipTeam, LucideIcon> = {
  music: Music2, service: Presentation, welcome: HandHeart, groups: UsersRound, admin: ClipboardList,
};

type LinkProps = {
  hrefFor: (view?: WorshipView) => string;
  beforeNavigate: (event: { preventDefault: () => void }) => void;
};

export function WorshipOverview({ week, current, hrefFor, taskHrefFor, beforeNavigate, canOpenAds }: LinkProps & {
  canOpenAds?: boolean;
  week: Week; current: string; taskHrefFor: (step: Step) => string;
}) {
  const { t } = useLanguage();
  const suggested = nextWorshipTask(week, current);
  const canOpen = (step: Step) => canOpenWorshipTask(week,step) || (step === "ads" && canOpenAds);
  const next = suggested && canOpen(suggested) ? suggested : undefined;
  const teams = (week.overviewTeams ?? worshipTeamIds).filter(id => tasksForWorshipView(id).length > 0);
  const needsAds = next === "ads" && !adsConfirmed(week);
  const nextStatus = next ? worshipTaskStatus(week, next, current) : undefined;

  return <div className={css.overview}>
    {next && <section className={css.nextTask} aria-labelledby="worship-next-task">
      <div>
        <p className={css.nextTaskLabel}>{t("wwNextTask")}{nextStatus && <TaskStatus status={nextStatus} />}</p>
        <h2 id="worship-next-task">{t(next === "script" ? "wwScriptText" : labels[next][0])}</h2>
        <p className={css.nextTaskHint}>
          {week.editableSteps?.includes(next) && t("wwMine")+" · "}
          {needsAds ? t("wwNextAdsHint") : t(labels[next][1])}
        </p>
        {next === "sermon" && !week.overviewTeams && <p className={css.sermonSummary}>{week.sermonInfo?.title || t("wwSermonMissing")}{week.sermonInfo?.passage && <small>{week.sermonInfo.passage}</small>}</p>}
        {nextStatus?.file && <small className={css.fileStatus}>{t(nextStatus.file)}</small>}
      </div>
      <Link className={css.nextTaskLink} href={taskHrefFor(next)}
        onNavigate={beforeNavigate} prefetch={false}>
        {t(needsAds ? "wwReviewAdsAction" : next === "sermon" && week.canSermon && week.sermon ? "wwSermonOpen" : "wwOpenTask")}<ArrowRight size={16} aria-hidden />
      </Link>
    </section>}

    <section className={`${css.workspaceSection} ${css.prepTasksSection}`}>
      <div className={css.overviewSectionTitle}>
        <h2>{t("wwTaskDetails")}</h2>
        {!!teams.length && <a className={css.teamJump} href="#worship-teams">{t("wwTeamPages")}<ChevronRight size={15} aria-hidden /></a>}
      </div>
      {steps.filter(key => key !== next).map(key => {
        const status = worshipTaskStatus(week, key, current);
        const body = <>
          <span className={css.detail}><strong>{t(key === "script" ? "wwScriptText" : labels[key][0])}</strong>
            <small>{week.editableSteps?.includes(key) && t("wwMine")+" · "}{week.tasks[key]?.assignee || t(labels[key][1])}</small>
            {key === "sermon" && !week.overviewTeams && (week.sermon !== "ready" || week.sermonInfo) && <span className={css.sermonSummary}>{week.sermonInfo?.title || t("wwSermonMissing")}{week.sermonInfo?.passage && <small>{week.sermonInfo.passage}</small>}</span>}
          </span>
          <span className={css.taskIndicators}>
            <TaskStatus status={status} />
            {status.file && <small className={css.fileStatus}>{t(status.file)}</small>}
          </span>
        </>;
        return canOpen(key) ? <Link key={key} href={taskHrefFor(key)} onNavigate={beforeNavigate} prefetch={false}
          className={css.prepTaskLink}>{body}<ChevronRight size={16} aria-hidden /></Link>
          : <div key={key} className={css.prepTaskLink}>{body}<span className={css.taskSpacer} aria-hidden /></div>;
      })}
    </section>

    {!!teams.length && <section className={`${css.workspaceSection} ${css.teamsSection}`} id="worship-teams">
      <h2>{t("wwTeams")}</h2>
      {teams.map(id => {
        const team = worshipTeams[id];
        const Icon = teamIcons[id];
        const tasks = tasksForWorshipView(id);
        const done = tasks.filter(key => worshipTaskProgress(week, key) === "done").length;
        return <Link key={id} href={hrefFor({ team: id })} onNavigate={beforeNavigate} prefetch={false}
          className={css.workspaceLink}>
          <Icon size={19} aria-hidden />
          <span className={css.detail}><strong>{t(team.title)}</strong><small>{t(team.description)}</small></span>
          <small className={css.teamProgress} data-team-complete={done === tasks.length}
            aria-label={`${t("wwDone")} ${done} / ${tasks.length}`}>{done} / {tasks.length}
            <TaskSegments tasks={tasks} week={week} current={current} />
          </small>
          <ChevronRight size={16} aria-hidden />
        </Link>;
      })}
    </section>}
  </div>;
}

const teamShortcuts = {
  admin: [
    { path: "/calendar", label: "calendar", icon: CalendarDays },
    { path: "/links", label: "navImportantLinks", icon: Link2 },
  ],
  welcome: [
    { path: "/new-family", label: "newcomers", icon: HandHeart },
    { path: "/new-family#new-family-graduates", label: "viewGraduates", icon: UsersRound },
    { path: "/attendance", label: "wwWelcomeAttendance", icon: ClipboardCheck },
  ],
  groups: [
    { path: "/sermons", label: "pdfGroup", icon: BookOpen },
    { path: "/groups", label: "groups", icon: UsersRound },
    { path: "/calendar", label: "calendar", icon: CalendarDays },
    { path: "/attendance", label: "wwGroupAttendance", icon: ClipboardCheck },
  ],
} satisfies Record<string, { path: string; label: MessageKey; icon: LucideIcon }[]>;

export function WorshipTeamShortcuts({ team, shortcuts, day, preview = false, beforeNavigate }: {
  team: WorshipTeam;
  shortcuts: readonly string[];
  day?: string;
  preview?: boolean;
  beforeNavigate?: LinkProps["beforeNavigate"];
}) {
  const { t, locale } = useLanguage();
  if (team !== "welcome" && team !== "groups" && team !== "admin") return null;
  const links = teamShortcuts[team].filter(item => preview || shortcuts.includes(item.path.split("#")[0]));
  return <section lang={locale} className={`${css.workspaceSection} ${css.shortcutSection}`} data-team-shortcuts={team}>
    <h2>{t("wwTeamResources")}{day && <small><time dateTime={day}>{day.replaceAll("-", ".")}</time></small>}</h2>
    {preview && <p className={css.empty}>{t("wwPreviewShortcut")}</p>}
    {!preview && links.length === 0 && <p className={css.empty}>{t("wwTeamNoLinks")}</p>}
    {links.map(({ path, label, icon: Icon }) => preview
      ? <div key={path} className={css.workspaceLink}><Icon size={18} aria-hidden /><strong>{t(label)}</strong></div>
      : <Link key={path} href={(path === "/calendar" || path === "/sermons") && day && isSunday(day) ? `${path}?date=${day}`
          : team === "welcome" && path === "/attendance" ? "/attendance?focus=extras#attendance-extra-entry" : path} className={css.workspaceLink} prefetch={false} onNavigate={beforeNavigate}>
        <Icon size={18} aria-hidden /><strong>{t(label)}</strong><ArrowRight size={16} aria-hidden />
      </Link>)}
  </section>;
}
