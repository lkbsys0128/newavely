"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { MemberName } from "@/components/member-name";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, CalendarDays, CakeSlice, Check, ChevronRight, ClipboardCheck, ClipboardList, Compass, HandHeart, LayoutGrid, LockKeyhole,
  MessageCircle, Music2, Presentation, RotateCcw, UsersRound, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { formatTurn, rotationCaption, rotationLabels, useRotations, type RotationSummary } from "@/lib/rotations";
import { navMessageKeys } from "@/lib/i18n";
import type { HomeWidgets } from "@/lib/supabase/home-widgets";
import { labels } from "@/lib/weekly-worship";
import { ministryTeamHref, tasksForWorshipView, worshipHref, worshipTeamHomeHref, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import styles from "./community-home.module.css";

const optional = {
  recommendation: "homeRecommendation",
  attendance: "attendance",
  calendar: "calendar",
  agenda: "communityHomeUpcoming",
  birthdays: "dashboardBirthdaysTitle",
  shortcuts: "navQuickLinks",
  notes: "communityHomeNotes",
} as const;
type WidgetId = keyof typeof optional | (typeof rotationLabels)[keyof typeof rotationLabels] | WorshipTeam;
type Preferences = Partial<Record<WidgetId, boolean>>;
const widgetIcons = {
  recommendation: Compass,
  prayerRotation: HandHeart, qtRotation: BookOpen,
  attendance: ClipboardCheck, calendar: CalendarDays, agenda: CalendarDays, birthdays: CakeSlice, shortcuts: LayoutGrid, notes: MessageCircle,
  music: Music2, service: Presentation, welcome: HandHeart, groups: UsersRound, admin: ClipboardList,
};

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener("newavely:home-widgets", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("newavely:home-widgets", notify);
  };
}

function readPreferences(raw: string | null): Preferences {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch { /* Ignore malformed browser preferences. */ }
  return {};
}

export function useHomeWidgets({ memberId, teams, attendance }: HomeWidgets, rotationsEnabled = false) {
  const key = memberId && `newavely:home-widgets:${memberId}`;
  const [local, setLocal] = useState<Preferences | null>(null);
  const raw = useSyncExternalStore(subscribe, () => {
    try { return key ? localStorage.getItem(key) : null; } catch { return null; }
  }, () => null);
  const choices = local ?? readPreferences(raw);

  function save(next: Preferences) {
    if (!key) return setLocal(next);
    try {
      if (Object.keys(next).length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setLocal(null);
      window.dispatchEvent(new Event("newavely:home-widgets"));
    } catch { setLocal(next); }
  }

  // Only iterate server-authorized teams, never keys read from storage.
  const visible = (id: WidgetId, fallback = true) => typeof choices[id] === "boolean" ? choices[id] : fallback;
  const activeTeams = teams.filter(({ team, assigned }) => visible(team, assigned));
  const [open, setOpen] = usePageDisclosure("home-options", false);
  const rotations = useRotations(true, !!memberId && rotationsEnabled &&
    (open || visible("prayerRotation", false) || visible("qtRotation", false)));
  const activeRotations = rotations?.lists.filter(({ kind }) => visible(rotationLabels[kind], false));
  return { open, setOpen, rotations, activeRotations, visible, activeTeams, teams, attendance, activeAttendance: visible("attendance") ? attendance : null, choices, temporary: !key || local !== null, save };
}

export function WidgetSettings({ open, setOpen, rotations, visible, teams, attendance, choices, temporary, save }: ReturnType<typeof useHomeWidgets>) {
  const { t } = useLanguage();
  const trigger = useRef<HTMLButtonElement>(null);
  const toggleLabel = t(open ? "close" : "homeCustomize");
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function option(id: WidgetId, label: string, fallback = true) {
    const active = visible(id, fallback);
    const Icon = widgetIcons[id];
    const action = t(active ? "homeRemoveWidget" : "homeAddWidget").replace("{name}", label);
    return <button type="button" key={id} aria-pressed={active} aria-label={action} title={action}
      onClick={() => save({ ...choices, [id]: !active })}>
      <Icon size={18} aria-hidden />
      <span>{label}</span>
      <span className={styles.check} aria-hidden>{active && <Check size={14} strokeWidth={3} />}</span>
    </button>;
  }
  return <div className={styles.settings} onKeyDown={event => {
    if (open && event.key === "Escape") close();
  }}>
    <button ref={trigger} type="button" title={toggleLabel} aria-label={toggleLabel}
      aria-expanded={open} aria-controls="home-options" onClick={() => setOpen(!open)}>
      {open ? <X size={19} aria-hidden /> : <LayoutGrid size={19} strokeWidth={1.6} aria-hidden />}
      <span>{toggleLabel}</span>
    </button>
    <section id="home-options" hidden={!open} aria-label={t("homeCustomize")}>
      <div className={styles.settingsHeading}>
        <h2>{t("homeCustomize")}</h2>
        <button type="button" onClick={() => save({})}><RotateCcw size={15} aria-hidden />{t("homeDefaults")}</button>
      </div>
      <p><LockKeyhole size={14} aria-hidden />{t("homePinned")}: {t("editionLatest")} · {t("communityHomeAnnouncements")}</p>
      <div className={styles.options}>
        {Object.entries(optional).filter(([id]) => id !== "attendance" || attendance).map(([id, label]) => option(id as keyof typeof optional, t(label), id !== "calendar"))}
      </div>
      {rotations && rotations.lists.length > 0 && <>
        <h3>{t("mxRotations")}</h3>
        <div className={styles.options}>
          {rotations.lists.map(({kind}) => option(rotationLabels[kind], t(rotationLabels[kind]), false))}
        </div>
      </>}
      {teams.length > 0 && <>
        <h3>{t("navMinistry")}</h3>
        <div className={styles.options}>
          {teams.map(({ team, assigned }) => option(team, t(worshipTeams[team].title), assigned))}
        </div>
      </>}
      <div className={styles.settingsFooter}>
        <small role="status">{t(temporary ? "homeTemporary" : "homeDevice")}</small>
        <button type="button" onClick={close}>{t("communityDone")}</button>
      </div>
    </section>
  </div>;
}

export function MinistryWidgets({ teams, attendance, rotations = [] }: { rotations?: RotationSummary[] } & Pick<HomeWidgets, "teams"> & Partial<Pick<HomeWidgets, "attendance">>) {
  const { t, locale } = useLanguage();
  if (!teams.length && !attendance && !rotations.length) return null;
  return <div className={styles.ministry}>
    {rotations.map(list => {
      const { kind, next } = list;
      const title = t(rotationLabels[kind]);
      const Icon = widgetIcons[rotationLabels[kind]];
      return <nav key={kind} aria-label={title}>
        <h2><Link href={"/space/rotations?kind=" + kind} prefetch={false}>
          <Icon size={18} aria-hidden /><span>{title}</span><ChevronRight size={16} aria-hidden />
        </Link></h2>
        <Link className={styles.rotation} href={"/space/rotations?kind=" + kind} prefetch={false}>
          {list.pair.map(({day,name},i) => <span key={day}>
            <small>{rotationCaption(list,i,locale)} · <time dateTime={day}>{day.slice(5).replace("-", "/")}</time></small>
            <strong>{name ? <MemberName inline name={name} /> : (locale === "ko" ? "연결 해제" : "Unlinked")}</strong>
          </span>)}
          <small>{t("mxRotations")} · <time dateTime={next}>{formatTurn(next, locale)}</time></small>
        </Link>
      </nav>;
    })}
    {attendance && <nav aria-label={t("attendance")}>
      <h2><Link href="/attendance" prefetch={false}>
        <ClipboardCheck size={18} aria-hidden /><span>{t("attendance")}</span><ChevronRight size={16} aria-hidden />
      </Link></h2>
      <div>
        {attendance.canCheck ? <>
          <Link href="/attendance#attendance-checklist" prefetch={false}>{t("viewAttendance")}</Link>
          <Link href="/attendance#attendance-members" prefetch={false}>{t("atByMember")}</Link>
        </> : attendance.canManageExtraCounts ? <Link href="/attendance?focus=extras" prefetch={false}>{t("atExtra")}</Link> : null}
        <Link href="/attendance#attendance-stats" prefetch={false}>{t("viewStatistics")}</Link>
      </div>
    </nav>}
    {teams.map(({ team, shortcuts }) => {
      const title = t(worshipTeams[team].title);
      const tasks = tasksForWorshipView(team);
      const Icon = widgetIcons[team];
      return <nav key={team} aria-label={title}>
        <h2><Link href={team === "music" ? ministryTeamHref(team) : worshipTeamHomeHref(team)} prefetch={false}>
          <Icon size={18} aria-hidden /><span>{title}</span><ChevronRight size={16} aria-hidden />
        </Link></h2>
        {(tasks.length > 0 || shortcuts.length > 0) && <div>
          {tasks.map(task => <Link key={task} href={worshipHref({ team, task })} prefetch={false}>
            {t(labels[task][0])}
          </Link>)}
          {shortcuts.map(path => <Link key={path}
            href={team === "welcome" && path === "/attendance" ? "/attendance?focus=extras" : path} prefetch={false}>
            {t(navMessageKeys[path])}
          </Link>)}
        </div>}
      </nav>;
    })}
  </div>;
}
