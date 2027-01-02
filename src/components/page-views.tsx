"use client";

import { rememberPage } from "@/lib/page-return";
import { navigateSection } from "@/lib/section-keyboard";
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import { TabTransition } from "./tab-transition";

type View = { id: string; label: MessageKey; aliases?: string[]; navigation?: boolean; count?: number };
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
  const tabHelpId = useId();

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
      rememberPage();
      window.history.pushState(null, "", `#${id}`);
      window.dispatchEvent(new Event("hashchange"));
    }
  }

  return (
    <ActivePageView.Provider value={active}>
      {navigationViews.length > 1 ? <>
        <span id={tabHelpId} hidden>{t("sectionKeyboardHint")}</span>
        <div ref={navigation} className="web-bulletin-reader-nav page-view-tabs" data-section-tabs="" data-compact-tabs={compact || undefined}
          role="group" aria-label={t("editorPageSections")} aria-describedby={tabHelpId} lang={locale}
          onKeyDown={event => navigateSection(event, index => select(navigationViews[index].id))}>
          {navigationViews.map(({ id, label, count }) => (
            <button aria-pressed={active === id} aria-describedby={tabHelpId} key={id} onClick={() => select(id)} type="button">
              <span>{t(label)}{count !== undefined && ` · ${count}`}</span>
            </button>
          ))}
        </div>
      </> : null}
      <TabTransition active={active} ids={navigationViews.map(view => view.id)} onChange={select}>{children}</TabTransition>
    </ActivePageView.Provider>
  );
}

export function PageView({ view, children, activeOnly = false, retainAfterVisit = false }: { view: string; children: ReactNode; activeOnly?: boolean; retainAfterVisit?: boolean }) {
  const active = useContext(ActivePageView);
  const [visited, setVisited] = useState(active === view);
  if (retainAfterVisit && active === view && !visited) setVisited(true);
  if (activeOnly && active !== view && !(retainAfterVisit && visited)) return null;
  return <div className="page-view" hidden={active !== view}>{children}</div>;
}
