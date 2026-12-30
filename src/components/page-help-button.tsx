"use client";

import { createContext, useContext, useRef, type ReactNode, type Ref, type RefObject } from "react";
import { useLanguage } from "./language-provider";
import css from "./page-help.module.css";

const HelpAction = createContext<RefObject<(() => void) | null> | null>(null);

export function PageHelpProvider({ children }: { children: ReactNode }) {
  const action = useRef<(() => void) | null>(null);
  return <HelpAction.Provider value={action}>{children}</HelpAction.Provider>;
}

export function useHelpAction() {
  return useContext(HelpAction);
}

// Keep the shared dialog in the layout, outside any form or sticky heading.
export function TitleHelp() {
  const action = useHelpAction();
  if (!action) return null;
  return <HelpButton inline onClick={() => action.current?.()} />;
}

export function HelpButton({ inline, onClick, ref }: {
  inline?: boolean;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { locale } = useLanguage();
  const label = locale === "ko" ? "사용법" : "Help";
  return (
    <button ref={ref} className={inline ? css.inline : css.trigger} type="button" aria-haspopup="dialog"
      aria-controls="page-help" aria-label={label} onClick={onClick} lang={locale}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
        strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
        <path d="M7.6 8a4.4 4.1 0 1 1 7.1 3.2C13 12.4 12 12.6 12 15"/>
        <circle cx="12" cy="19.5" r="1.25" fill="currentColor" stroke="none"/>
      </svg>
      {!inline && <span aria-hidden="true">{label}</span>}
    </button>
  );
}
