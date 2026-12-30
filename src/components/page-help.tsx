"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { NavItem } from "@/lib/navigation";
import { pageHelp } from "@/lib/page-help";
import { useLanguage } from "./language-provider";
import { useScrollVisibility } from "./use-scroll-visibility";
import { HelpButton, useRegisterHelpAction } from "./page-help-button";
import css from "./page-help.module.css";

const mobileHelp = "(max-width: 760px), (max-width: 950px) and (max-height: 480px) and (orientation: landscape)";

export function PageHelp({ items, signedIn, closeMenu }: {
  items: readonly NavItem[];
  signedIn: boolean;
  closeMenu: () => void;
}) {
  const { t, locale } = useLanguage();
  const path = usePathname();
  const query = useSearchParams();
  const register = useRegisterHelpAction();
  const trigger = useRef<HTMLButtonElement>(null);
  useScrollVisibility(trigger, path + "?" + query.toString(), "(width > 760px) and (height > 480px), (width > 950px)");
  const panel = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<string>();
  const { title, tips } = pageHelp(path, query, items, signedIn, mode)(locale);
  const label = locale === "ko" ? "사용법" : "Help";

  useEffect(() => {
    const dialog = panel.current;
    const mobile = window.matchMedia(mobileHelp);
    const dismiss = () => dialog?.close();
    function outside(event: Event) {
      if (dialog?.open && !dialog.matches(":modal") && event.target instanceof Node &&
          !dialog.contains(event.target) && !trigger.current?.contains(event.target)) dismiss();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && dialog?.open && !dialog.matches(":modal")) {
        dismiss();
        trigger.current?.focus({ preventScroll: true });
      }
    }
    mobile.addEventListener("change", dismiss);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      dismiss();
      mobile.removeEventListener("change", dismiss);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [path, query, signedIn]);

  const toggle = useCallback(() => {
    const dialog = panel.current;
    if (!dialog) return;
    if (dialog.open) return dialog.close();
    // The page already knows which actions are available for the selected week.
    setMode(document.querySelector<HTMLElement>("main [data-help-mode]")?.dataset.helpMode);
    closeMenu();
    if (window.matchMedia(mobileHelp).matches) dialog.showModal();
    else dialog.show();
    dialog.scrollTop = 0;
  }, [closeMenu]);

  useImperativeHandle(register, () => ({ toggle }), [toggle]);

  return <>
    <HelpButton ref={trigger} onClick={toggle} />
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
  </>;
}
