"use client";

import { CircleHelp } from "lucide-react";
import { createContext, startTransition, useCallback, useContext, useState, type ReactNode } from "react";
import { useLanguage } from "./language-provider";
import css from "./page-help.module.css";

type HelpAction = { toggle: () => void };
const Action = createContext<HelpAction | null | undefined>(undefined);
const RegisterAction = createContext<((value: HelpAction | null) => void) | null>(null);

export function PageHelpProvider({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<HelpAction | null>(null);
  // Registering help must not interrupt hydration of the page's Suspense boundary.
  const register = useCallback((next: HelpAction | null) => {
    startTransition(() => setAction(next));
  }, []);
  return <RegisterAction.Provider value={register}>
    <Action.Provider value={action}>{children}</Action.Provider>
  </RegisterAction.Provider>;
}

export function useRegisterHelpAction() {
  return useContext(RegisterAction);
}

// Keep the shared dialog in the layout, outside any form or sticky heading.
export function TitleHelp() {
  const action = useContext(Action);
  const { locale } = useLanguage();
  if (action === undefined) return null;
  return (
    <button className={css.inline} type="button" disabled={!action} aria-haspopup="dialog"
      aria-controls="page-help" aria-label={locale === "ko" ? "사용법" : "Help"} onClick={action?.toggle} lang={locale}>
      <CircleHelp size={22} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
