"use client";
import { useState } from "react";
import { useLanguage } from "./language-provider";
import { roleViewLabels, roleViewSnapshot, type ViewRole } from "@/lib/role-view";
import { navMessageKeys } from "@/lib/i18n";
import styles from "./sermon-workflow.module.css";

export function RoleViewInspector() {
  const { t, locale } = useLanguage();
  const [role, setRole] = useState<ViewRole>("member");
  const snapshot = roleViewSnapshot(role);
  return <section className={styles.section} id="role-view-inspector" lang={locale}>
    <h2>{t("roleViews")}</h2><p className="meta">{t("roleViewOnly")}</p>
    <label className={styles.field}>{t("roleViewRole")}<select value={role} onChange={e => setRole(e.target.value as ViewRole)}>
      {(Object.keys(roleViewLabels) as ViewRole[]).map(value => <option key={value} value={value}>{t(roleViewLabels[value])}</option>)}
    </select></label>
    <div aria-live="polite"><p>{t(snapshot.scope)}</p><h3>{t("roleViewMenu")}</h3><div className={styles.menu}>{snapshot.rows.filter(row => row.visible).map(row => <span key={row.href}>{t(navMessageKeys[row.href])}</span>)}</div>
      {snapshot.rows.map(row => <div className={styles.accessRow} key={row.href}><strong>{t(navMessageKeys[row.href])}</strong><span>{t(row.visible ? "roleViewMenu" : "roleViewHidden")}<br />{t(row.detail)}</span></div>)}
    </div>
  </section>;
}
