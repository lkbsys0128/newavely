"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { applyPractice, resumePractice } from "@/lib/group-year-practice";
import { Dialog, YearPlanner } from "./year-planner";
import css from "./years.module.css";

export function YearPractice({ scope, owner }: { scope: string; owner: boolean }) {
  const { t, locale } = useLanguage();
  const key = "newavely:group-practice:v1:" + scope + ":" + owner;
  const [session, setSession] = useState<ReturnType<typeof resumePractice> | null>(null);
  const [generation, reset] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [warning, setWarning] = useState(false);

  useEffect(() => {
    try { setSession(resumePractice(owner, sessionStorage.getItem(key))); }
    catch {
      setSession(resumePractice(owner, null));
      setWarning(true);
    }
  }, [key, owner]);

  return <>
    <div className={css.practice} lang={locale}>
      <div>
        <strong>{t("planPractice")}</strong>
        <small>{t("planPracticeNotice")}</small>
        {warning && <small role="alert">{t("planPracticeStorage")}</small>}
      </div>
      <button type="button" disabled={!session} onClick={() => setConfirming(true)}>
        <RotateCcw size={16} aria-hidden />{t("planPracticeReset")}
      </button>
    </div>
    {confirming && <div className={css.page} lang={locale}>
      <Dialog title={t("planPracticeReset")} close={() => setConfirming(false)}>
        <p>{t("planPracticeConfirm")}</p>
        <div className={css.bar}>
          <button onClick={() => setConfirming(false)}>{t("planCancel")}</button>
          <button className={css.primary} onClick={() => {
            try { sessionStorage.removeItem(key); setWarning(false); }
            catch { setWarning(true); }
            setSession(resumePractice(owner, null));
            reset(count => count + 1);
            setConfirming(false);
          }}>{t("planPracticeReset")}</button>
        </div>
      </Dialog>
    </div>}
    {session && <YearPlanner key={generation} initial={session.practice.state} practice={{
      history: id => session.practice.history.get(id) ?? null,
      submit(action, draft) {
        const edit = { action, draft, date: new Date().toISOString() };
        const practice = applyPractice(session.practice, edit);
        const edits = [...session.edits, edit];
        try { sessionStorage.setItem(key, JSON.stringify(edits)); setWarning(false); }
        catch { setWarning(true); }
        setSession({ practice, edits });
        return practice.state;
      },
    }} />}
  </>;
}
