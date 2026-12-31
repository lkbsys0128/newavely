"use client";

import { useState, useSyncExternalStore } from "react";
import { RotateCcw } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { applyPractice, resumePractice } from "@/lib/group-year-practice";
import { Dialog, YearPlanner } from "./year-planner";
import css from "./years.module.css";

const subscribe = () => () => {};

export function YearPractice({ scope, owner, draftOnly = false }: { scope: string; owner: boolean; draftOnly?: boolean }) {
  // Mount the planner only once the tab's saved roster is available.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const key = "newavely:group-practice:v1:" + scope + ":" + owner + (draftOnly ? ":draft" : "");
  return ready ? <PracticeSession key={key} storageKey={key} owner={owner} draftOnly={draftOnly} /> : null;
}

function PracticeSession({ storageKey, owner, draftOnly }: { storageKey: string; owner: boolean; draftOnly: boolean }) {
  const { t, locale } = useLanguage();
  const [session, setSession] = useState(() => {
    try { return { ...resumePractice(owner, sessionStorage.getItem(storageKey)), warning: false }; }
    catch { return { ...resumePractice(owner, null), warning: true }; }
  });
  const [generation, reset] = useState(0);
  const [confirming, setConfirming] = useState(false);
  function persist(next: ReturnType<typeof resumePractice>) {
    try {
      if (next.edits.length) sessionStorage.setItem(storageKey, JSON.stringify(next.edits));
      else sessionStorage.removeItem(storageKey);
      setSession({ ...next, warning: false });
    } catch {
      setSession({ ...next, warning: true });
    }
  }

  return <>
    <div className={css.practice} lang={locale}>
      <div>
        <strong>{t("planPractice")}</strong>
        <small>{t("planPracticeNotice")}</small>
        {session.warning && <small role="alert">{t("planPracticeStorage")}</small>}
      </div>
      <button type="button" onClick={() => setConfirming(true)}>
        <RotateCcw size={16} aria-hidden />{t("planPracticeReset")}
      </button>
    </div>
    {confirming && <div className={css.page} lang={locale}>
      <Dialog title={t("planPracticeReset")} close={() => setConfirming(false)}>
        <p>{t("planPracticeConfirm")}</p>
        <div className={css.bar}>
          <button onClick={() => setConfirming(false)}>{t("planCancel")}</button>
          <button className={css.primary} onClick={() => {
            persist(resumePractice(owner, null));
            reset(count => count + 1);
            setConfirming(false);
          }}>{t("planPracticeReset")}</button>
        </div>
      </Dialog>
    </div>}
    <YearPlanner key={generation} initial={session.practice.state} draftOnly={draftOnly} practice={{
      history: id => session.practice.history.get(id) ?? null,
      submit(action, draft) {
        if (draftOnly && action !== "save") throw new Error("Draft only");
        const edit = { action, draft, date: new Date().toISOString() };
        const practice = applyPractice(session.practice, edit);
        const edits = [...session.edits, edit];
        persist({ practice, edits });
        return practice.state;
      },
    }} />
  </>;
}
