"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { bulletinPrayerRoster } from "@/app/bulletin/prayer-roster";
import type { BulletinContent } from "@/lib/bulletin-content";
import {
  applyPrayerRoster, parsePrayerNames, prayerDefaults, prayerName, prayerRow, setPrayerName,
  validPrayerRoster, type PrayerRoster,
} from "@/lib/bulletin-prayer-roster";
import { upcomingSunday } from "@/lib/sermons";
import { validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { useLanguage } from "./language-provider";
import styles from "./bulletin-editor.module.css";

// Keep settings outside BulletinContent, including when switching tabs or previewing.
export function useBulletinPrayerRoster(date: string, creating: boolean, setContent: Dispatch<SetStateAction<BulletinContent>>) {
  const { t } = useLanguage();
  const [initialDate] = useState(date);
  const [saved, setSaved] = useState<PrayerRoster | null>(null);
  const [busy, setBusy] = useState(true);
  const [start, setStart] = useState("");
  const [text, setText] = useState("");
  const [message, setMessage] = useState<"" | "bulletinRosterInvalid" | "bulletinRosterConflict" | "bulletinRosterError" | "bulletinRosterSaved">("");
  const [reload, setReload] = useState(0);
  const draft = { start, names: parsePrayerNames(text), version: saved?.version ?? 0 };
  const dirty = !!saved && (start !== saved.start || draft.names.join("\n") !== saved.names.join("\n"));

  useEffect(() => {
    let cancelled = false;
    void bulletinPrayerRoster().then(result => {
      if (cancelled) return;
      if ("data" in result) {
        const roster = result.data;
        const settings = { ...roster, start: roster.start || (validAnnouncementDate(initialDate) ? upcomingSunday(initialDate) : "") };
        setSaved(settings);
        setStart(settings.start);
        setText(settings.names.join("\n"));
        if (creating && !reload && roster.names.length) {
          setContent(old => applyPrayerRoster(old, initialDate, roster));
        }
      } else setSaved(null);
    }).catch(() => { if (!cancelled) setSaved(null); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [creating, initialDate, reload, setContent]);

  async function save() {
    if (busy || !saved || !dirty) return;
    if (!validPrayerRoster(draft)) return setMessage("bulletinRosterInvalid");
    if (!draft.names.length && !confirm(t("bulletinRosterConfirm"))) return;
    setBusy(true);
    try {
      const result = await bulletinPrayerRoster(draft);
      if ("error" in result) {
        setMessage(result.error === "conflict" ? "bulletinRosterConflict" : "bulletinRosterError");
        return;
      }
      setSaved(result.data);
      setText(result.data.names.join("\n"));
      setContent(old => applyPrayerRoster(old, date, result.data));
      setMessage("bulletinRosterSaved");
    } catch { setMessage("bulletinRosterError"); }
    finally { setBusy(false); }
  }

  return {
    busy, dirty, saved, draft, text, message, save,
    changeDate(day: string) {
      if (saved?.names.length) setContent(old => applyPrayerRoster(old, day, saved, date));
      if (saved && !saved.version && !dirty && validAnnouncementDate(day)) {
        const first = upcomingSunday(day);
        setStart(first);
        setSaved({ ...saved, start: first });
      }
    },
    setStart(value: string) { setStart(value); setMessage(""); },
    setText(value: string) { setText(value); setMessage(""); },
    apply() { if (saved) setContent(old => applyPrayerRoster(old, date, saved)); },
    reset() { if (saved) { setStart(saved.start); setText(saved.names.join("\n")); setMessage(""); } },
    reload() { setBusy(true); setMessage(""); setReload(value => value + 1); },
  };
}

export function BulletinPrayerFields({ roster, date, content, update, generating }: {
  roster: ReturnType<typeof useBulletinPrayerRoster>; date: string; content: BulletinContent;
  update: (fn: (next: BulletinContent) => void) => void; generating: boolean;
}) {
  const { t, locale } = useLanguage();
  const { saved, draft, dirty, busy } = roster;
  const planned = prayerDefaults(date, draft);
  const full = content.sections[0].rows.length >= 50;
  const slots = ["current", "next"] as const;
  const conflict = roster.message === "bulletinRosterConflict";
  return <div className={styles.rotation} lang={locale}>
    <div className={styles.prayerNames}>
      {slots.map(slot => <label key={slot}>{t(slot === "current" ? "bulletinPrayerCurrent" : "bulletinNextPrayer")}
        <input maxLength={120} disabled={generating || (full && !prayerRow(content, slot))} value={prayerName(content, slot)}
          onChange={e => { const name = e.target.value; update(next => setPrayerName(next, slot, name)); }} />
      </label>)}
    </div>
    {full && slots.some(slot => !prayerRow(content, slot)) && <small role="status">{t("bulletinRosterFull")}</small>}
    {saved ? <details className="web-bulletin-attachments" open={dirty || undefined}>
      <summary>{t("bulletinRosterTitle")} {draft.names.length > 0 && "· " + draft.names.length}</summary>
      <div className="web-bulletin-extra">
        <small>{t("bulletinRosterHint")}</small>
        <label>{t("bulletinRosterStart")}<input type="date" min="2000-01-02" step={7} value={draft.start} onChange={e => roster.setStart(e.target.value)} /></label>
        <label>{t("bulletinRosterNames")}<textarea id="bulletin-roster-names" rows={5} maxLength={12100} value={roster.text} onChange={e => roster.setText(e.target.value)} /></label>
        {dirty && !validPrayerRoster(draft) ? <small role="alert">{t("bulletinRosterInvalid")}</small> :
          (planned.current || planned.next) && <small>{t("bulletinPrayerCurrent")}: {planned.current || "–"} · {t("bulletinNextPrayer")}: {planned.next || "–"}</small>}
        <div className={styles.rotationTools}>
          {dirty ? <>
            <button type="button" className="secondary-button" disabled={generating || busy || !validPrayerRoster(draft)} onClick={roster.save}>
              {draft.names.length ? <Save size={16} /> : <Trash2 size={16} />}{t(draft.names.length ? "bulletinRosterSave" : "bulletinRosterClear")}
            </button>
            <button type="button" className="prayer-icon-button" aria-label={t("bulletinRosterReset")} title={t("bulletinRosterReset")} onClick={roster.reset}><RotateCcw size={16} /></button>
          </> : planned.next && <button type="button" className="secondary-button" disabled={generating} onClick={roster.apply}><RefreshCw size={16} />{t("bulletinRosterApply")}</button>}
        </div>
      </div>
    </details> : !busy && <small role="status">{t("bulletinRosterUnavailable")}</small>}
    {roster.message && <small role="status">{t(roster.message)}</small>}
    {(conflict || (!saved && !busy)) && <button type="button" className="secondary-button" onClick={roster.reload}><RefreshCw size={16} />{t("bulletinRosterReload")}</button>}
  </div>;
}
