"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { useLanguage } from "./language-provider";
import { roleViewLabels, type ViewRole } from "@/lib/role-view";
import { roleLabReturnUrl } from "@/lib/role-lab-config";
import { exitRoleLab, switchRoleLab } from "@/app/role-lab/actions";
import styles from "./role-lab.module.css";

export type RoleLabChoice = { id: string; role: ViewRole; groupLabel: string };
export function RoleLabBar({ choices, current, authorized }: { choices: RoleLabChoice[]; current: string; authorized: boolean }) {
  const { t, locale } = useLanguage();
  const [selected, setSelected] = useState(current);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bar.current) return;
    const update = () => document.documentElement.style.setProperty("--role-lab-height", `${bar.current?.getBoundingClientRect().height ?? 0}px`);
    const observer = new ResizeObserver(update); observer.observe(bar.current); update();
    return () => { observer.disconnect(); document.documentElement.style.removeProperty("--role-lab-height"); };
  }, []);
  return <div ref={bar} className={styles.bar} lang={locale}>
    <div className={styles.caption}><strong><FlaskConical size={17} aria-hidden="true" />{t("roleLabTitle")}</strong><small>{t("roleLabNotice")}</small></div>
    {authorized ? <form className={styles.controls} onSubmit={event => {
      event.preventDefault();
      if (!selected || selected === current || !confirm(t("roleLabDiscard"))) return;
      startTransition(async () => {
        setFailed(false);
        try { const result = await switchRoleLab(selected); if (result.ok) window.location.assign("/"); else setFailed(true); }
        catch { setFailed(true); }
      });
    }}>
      <label className={styles.hiddenLabel} htmlFor="role-lab-identity">{t("roleLabSelect")}</label>
      <select id="role-lab-identity" value={selected} disabled={pending} onChange={event => setSelected(event.target.value)}>
        <option value="" disabled>{t("roleLabChoose")}</option>
        {choices.map(choice => <option key={choice.id} value={choice.id}>{t(roleViewLabels[choice.role])}{choice.groupLabel ? ` · ${choice.groupLabel}` : ""}</option>)}
      </select>
      <button type="submit" disabled={pending || !selected || selected === current}>{t(pending ? "roleLabPending" : "roleLabSwitch")}</button>
    </form> : <a href="/role-lab" className="meta">{t("roleLabExpired")}</a>}
    <form action={exitRoleLab} className={styles.returnForm}><button type="submit" className={styles.return}><ArrowLeft size={16} aria-hidden="true" />{t("roleLabReturn")}</button></form>
    <noscript><a href={roleLabReturnUrl}>{t("roleLabReturn")}</a></noscript>
    {failed ? <p className={styles.error} role="alert">{t("roleLabFailed")}</p> : null}
  </div>;
}
