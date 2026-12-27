"use client";

import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  BookOpen, CalendarDays, CalendarPlus, ChartNoAxesColumn, ClipboardCheck, Files, HandHeart,
  History, IdCard, Inbox, LayoutList, Link2, ListChecks, ListPlus, MessageSquareText, Network,
  PencilLine, Send, Settings2, ShieldCheck, UserRoundCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import { TabTransition } from "./tab-transition";

type View = { id: string; label: MessageKey; aliases?: string[]; navigation?: boolean; count?: number };
const sectionIcons: Partial<Record<MessageKey, LucideIcon>> = {
  profile: IdCard,
  profileSettings: Settings2,
  viewBasicInfo: IdCard,
  viewUpdates: MessageSquareText,
  viewLinkAccount: Link2,
  viewAdditionalInfo: ListPlus,
  viewAttendanceHistory: ClipboardCheck,
  viewCare: HandHeart,
  viewFields: Settings2,
  groupOverview: LayoutList,
  groupByGroup: Network,
  viewPrayerOrder: ListChecks,
  viewPrayerHistory: History,
  viewOverview: LayoutList,
  viewStatistics: ChartNoAxesColumn,
  viewBirthdays: CalendarDays,
  viewGroupRoster: UsersRound,
  viewMinistries: HandHeart,
  viewMonth: CalendarDays,
  viewSchedule: LayoutList,
  viewCalendarEdit: CalendarPlus,
  viewRoster: UsersRound,
  viewDuplicates: Files,
  viewApplications: UserRoundPlus,
  viewFeedbackInbox: Inbox,
  viewFeedbackSent: Send,
  viewCompose: PencilLine,
  viewAttendance: ClipboardCheck,
  mxPrayerTab: HandHeart,
  viewSermonEditor: PencilLine,
  sermonRecent: BookOpen,
  pcReviewQueue: Inbox,
  pcMine: ShieldCheck,
  pcManageTab: UsersRound,
  viewLinkRequests: Link2,
  viewAccountRestore: UserRoundCheck,
  withdrawalAccount: Settings2,
  withdrawalQueue: Inbox,
  roleViews: IdCard,
};
const ActivePageView = createContext<string | undefined>(undefined);

function subscribe(sync: () => void) {
  window.addEventListener("hashchange", sync);
  window.addEventListener("popstate", sync);
  return () => {
    window.removeEventListener("hashchange", sync);
    window.removeEventListener("popstate", sync);
  };
}

function readHash() { return window.location.hash.slice(1); }
function readServerHash() { return ""; }

export function PageViews({ views, defaultView, children, compact = false }: {
  views: View[];
  defaultView: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const { t, locale } = useLanguage();
  const hash = useSyncExternalStore(subscribe, readHash, readServerHash);
  const active = views.find(({ id, aliases }) => id === hash || aliases?.includes(hash))?.id ?? defaultView;
  const navigationViews = views.filter((view) => view.navigation !== false);
  const navigation = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = navigation.current;
    const selected = list?.querySelector('[aria-pressed="true"]');
    if (!list || !selected || list.clientWidth >= list.scrollWidth) return;
    const viewport = list.getBoundingClientRect();
    const tab = selected.getBoundingClientRect();
    if (tab.right > viewport.right) list.scrollLeft += tab.right - viewport.right;
    if (tab.left < viewport.left) list.scrollLeft += tab.left - viewport.left;
  }, [active, locale]);

  function select(id: string) {
    if (active !== id) {
      window.history.pushState(null, "", `#${id}`);
      window.dispatchEvent(new Event("hashchange"));
    }
  }

  return (
    <ActivePageView.Provider value={active}>
      {navigationViews.length > 1 ? <div ref={navigation} className="web-bulletin-reader-nav page-view-tabs" data-section-tabs="" data-compact-tabs={compact || undefined} role="group" aria-label={t("editorPageSections")} lang={locale}>
        {navigationViews.map(({ id, label, count }) => {
          const Icon = sectionIcons[label] ?? LayoutList;
          return <button aria-pressed={active === id} key={id} onClick={() => select(id)} type="button">
            <Icon className="section-tab-icon" aria-hidden="true" />
            <span>{t(label)}{count !== undefined && ` · ${count}`}</span>
          </button>;
        })}
      </div> : null}
      <TabTransition active={active} ids={navigationViews.map(view => view.id)} onChange={select}>{children}</TabTransition>
    </ActivePageView.Provider>
  );
}

export function PageView({ view, children, activeOnly = false }: { view: string; children: ReactNode; activeOnly?: boolean }) {
  const active = useContext(ActivePageView);
  if (activeOnly && active !== view) return null;
  return <div className="page-view" hidden={active !== view}>{children}</div>;
}
