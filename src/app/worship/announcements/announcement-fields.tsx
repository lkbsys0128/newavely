"use client";

import { announcementPhases, type AnnouncementRow } from "@/lib/announcements";
import { useLanguage } from "@/components/language-provider";
import css from "./announcements.module.css";

export const emptyAnnouncement: AnnouncementRow = { title: "", body: "", category: "", phase: "start", url: "" };
export const phaseLabels = { start: "adsPhaseStart", end: "adsPhaseEnd", other: "adsPhaseOther" } as const;

export function AnnouncementFields({ row, change, disabled }: { row: AnnouncementRow; change: (row: AnnouncementRow) => void; disabled: boolean }) {
  const { t } = useLanguage();
  return <fieldset className={css.form} disabled={disabled}>
    <label>{t("adsTitle")}<input required value={row.title} maxLength={120} onChange={e => change({ ...row, title: e.target.value })} /></label>
    <label>{t("adsBody")}<textarea required value={row.body} maxLength={10000} onChange={e => change({ ...row, body: e.target.value })} /></label>
    <label>{t("adsCategory")}<input value={row.category} maxLength={60} onChange={e => change({ ...row, category: e.target.value })} /></label>
    <label>{t("adsLink")}<input type="url" value={row.url} maxLength={2000} onChange={e => change({ ...row, url: e.target.value })} /></label>
    <label>{t("adsPhase")}<select value={row.phase} onChange={e => {
      const phase = announcementPhases.find(value => value === e.target.value);
      if (phase) change({ ...row, phase });
    }}>
      {announcementPhases.map(phase => <option key={phase} value={phase}>{t(phaseLabels[phase])}</option>)}
    </select></label>
  </fieldset>;
}
