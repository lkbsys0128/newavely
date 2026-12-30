"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { NavItem } from "@/lib/navigation";
import { pageHelp } from "@/lib/page-help";
import { useLanguage } from "./language-provider";
import { useRegisterHelpAction } from "./page-help-button";
import css from "./page-help.module.css";

export function PageHelp({ items, signedIn, closeMenu }: {
  items: readonly NavItem[];
  signedIn: boolean;
  closeMenu: () => void;
}) {
  const { t, locale } = useLanguage();
  const path = usePathname();
  const query = useSearchParams();
  const register = useRegisterHelpAction();
  const panel = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<string>();
  const { title, tips } = pageHelp(path, query, items, signedIn, mode)(locale);
  const label = locale === "ko" ? "사용법" : "Help";

  useEffect(() => {
    const dialog = panel.current;
    return () => dialog?.close();
  }, [path, query, signedIn]);

  const toggle = useCallback(() => {
    const dialog = panel.current;
    if (!dialog) return;
    if (dialog.open) return dialog.close();
    // The page already knows which actions are available for the selected week.
    setMode(document.querySelector<HTMLElement>("main [data-help-mode]")?.dataset.helpMode);
    closeMenu();
    dialog.showModal();
    dialog.scrollTop = 0;
  }, [closeMenu]);

  useImperativeHandle(register, () => ({ toggle }), [toggle]);

  return (
    <dialog id="page-help" className={css.dialog} ref={panel} lang={locale}
      aria-labelledby="page-help-title" onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
      <div className={css.content}>
        <header>
          <h2 id="page-help-title">{title} <span>{label}</span></h2>
          <button type="button" aria-label={t("close")} onClick={() => panel.current?.close()}>
            <X size={21} aria-hidden />
          </button>
        </header>
        <dl>
          {tips.map(tip => <div key={tip.label}>
            <dt>{tip.label}</dt>
            <dd>{tip.text}</dd>
          </div>)}
        </dl>
        {path !== "/guide" && <Link href="/guide" prefetch={false} onNavigate={() => panel.current?.close()}>
          {t("firstVisitGuide")} <ArrowRight size={16} aria-hidden />
        </Link>}
      </div>
    </dialog>
  );
}
