"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, ChevronRight, LockKeyhole, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";
import type { HomeWidgets } from "@/lib/supabase/home-widgets";
import { labels } from "@/lib/weekly-worship";
import { ministryTeamHref, tasksForWorshipView, worshipHref, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import styles from "./community-home.module.css";

const optional = {
  agenda: "communityHomeUpcoming",
  birthdays: "dashboardBirthdaysTitle",
  shortcuts: "navQuickLinks",
  notes: "memberNotesTitle",
} as const;
type WidgetId = keyof typeof optional | WorshipTeam;
type Preferences = Partial<Record<WidgetId, boolean>>;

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

export function useHomeWidgets({ memberId, teams }: HomeWidgets) {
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
  return { visible, activeTeams, teams, choices, temporary: !key || local !== null, save };
}

export function WidgetSettings({ visible, teams, choices, temporary, save }: ReturnType<typeof useHomeWidgets>) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function option(id: WidgetId, label: string, fallback = true) {
    return <label key={id}>
      <input type="checkbox" checked={visible(id, fallback)}
        onChange={event => save({ ...choices, [id]: event.target.checked })} />
      {label}
    </label>;
  }
  return <div className={styles.settings} onKeyDown={event => {
    if (open && event.key === "Escape") {
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button ref={trigger} type="button" title={t("homeCustomize")} aria-label={t("homeCustomize")}
      aria-expanded={open} aria-controls="home-options" onClick={() => setOpen(!open)}>
      {open ? <X size={18} aria-hidden /> : <SlidersHorizontal size={18} aria-hidden />}
      {t("homeCustomize")}
    </button>
    <section id="home-options" hidden={!open} aria-label={t("homeCustomize")}>
      <p><LockKeyhole size={14} aria-hidden />{t("homePinned")}: {t("editionLatest")} · {t("communityHomeAnnouncements")}</p>
      <div className={styles.options}>
        {Object.entries(optional).map(([id, label]) => option(id as keyof typeof optional, t(label)))}
      </div>
      {teams.length > 0 && <>
        <h2>{t("navMinistry")}</h2>
        <div className={styles.options}>
          {teams.map(({ team, assigned }) => option(team, t(worshipTeams[team].title), assigned))}
        </div>
      </>}
      <div className={styles.settingsFooter}>
        <small role="status">{t(temporary ? "homeTemporary" : "homeDevice")}</small>
        <button type="button" onClick={() => save({})}><RotateCcw size={15} aria-hidden />{t("homeDefaults")}</button>
      </div>
    </section>
  </div>;
}

export function MinistryWidgets({ teams }: Pick<HomeWidgets, "teams">) {
  const { t } = useLanguage();
  if (!teams.length) return null;
  return <section className={styles.ministry} aria-label={t("homeMyTeams")}>
    {teams.map(({ team, shortcuts }) => {
      const title = t(worshipTeams[team].title);
      const tasks = tasksForWorshipView(team);
      return <nav key={team} aria-label={title}>
        <h2><Link href={ministryTeamHref(team)} prefetch={false}>
          {title}<ChevronRight size={16} aria-hidden />
        </Link></h2>
        <div>
          {tasks.map(task => <Link key={task} href={worshipHref({ team, task })} prefetch={false}>
            {t(labels[task][0])}<ArrowUpRight size={14} aria-hidden />
          </Link>)}
          {!tasks.length && !shortcuts.length && <Link href={worshipHref({ team })} prefetch={false}>
            {t("wwWeeklyPrep")}<ArrowUpRight size={14} aria-hidden />
          </Link>}
          {shortcuts.map(path => <Link key={path} href={path} prefetch={false}>
            {t(navMessageKeys[path])}<ArrowUpRight size={14} aria-hidden />
          </Link>)}
        </div>
      </nav>;
    })}
  </section>;
}
