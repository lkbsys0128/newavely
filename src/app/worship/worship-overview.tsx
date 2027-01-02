"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, ChevronRight, ClipboardCheck, HandHeart, Link2, UsersRound, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { adsConfirmed } from "@/lib/worship-materials";
import { isSunday, labels, type Step, type Week } from "@/lib/weekly-worship";
import { nextWorshipTask, worshipTaskProgress, worshipTaskStatus } from "@/lib/worship-progress";
import { canOpenWorshipTask, type WorshipTeam, type WorshipView } from "@/lib/worship-workspaces";
import css from "./worship.module.css";
import { TaskStatus } from "./task-progress";
import { PrepSections } from "./prep-sections";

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
  const needsAds = next === "ads" && !adsConfirmed(week);
  const shortcut = next && <Link className={css.nextTaskLink} href={taskHrefFor(next)}
    onNavigate={beforeNavigate} prefetch={false}>
    <span>{t("wwNextTask")}</span>
    <strong>{t(needsAds ? "wwReviewAdsAction" : next === "script" ? "wwScriptText" : labels[next][0])}</strong>
    <ArrowRight size={16} aria-hidden />
  </Link>;

  return <PrepSections
    shortcut={shortcut}
    teamHref={team => !week.overviewTeams || week.overviewTeams.includes(team) ? hrefFor({ team }) : undefined}
    beforeNavigate={beforeNavigate}
    isDone={key => worshipTaskProgress(week, key) === "done"}
    renderTask={key => {
      const status = worshipTaskStatus(week, key, current);
      const assignee = week.tasks[key]?.assignee || (key === "ads" && t("wwAdsOwner"));
      const owner = [week.editableSteps?.includes(key) && t("wwMine"), assignee].filter(Boolean).join(" · ");
      const body = <>
        <span className={css.detail}><strong>{t(key === "script" ? "wwScriptText" : labels[key][0])}</strong>
          {owner && <small>{owner}</small>}
          {key === "ads" && needsAds && <small>{t("wwNextAdsHint")}</small>}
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
    }}
  />;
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
