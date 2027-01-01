"use client";

import { MemberNames } from "@/components/member-name";
import { useEffect, useState } from "react";
import { RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { bulletinPrayerRoster } from "@/app/bulletin/prayer-roster";
import {
  parsePrayerNames, prayerDefaults,
  validPrayerRoster, type PrayerRoster,
} from "@/lib/bulletin-prayer-roster";
import { upcomingSunday } from "@/lib/sermons";
import { validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { useLanguage } from "@/components/language-provider";
import styles from "./prayer-assignment.module.css";

export function PrayerRotation({ date, preview, onApply, onSaved, onDirty, disabled }: {
  date: string; preview: boolean; onApply: (current: string, next: string) => void;
  onSaved: (current: string) => void; onDirty: (value: boolean) => void; disabled: boolean;
}) {
  const { t } = useLanguage();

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
    const sample = { data: { version: 1, start: date, names: ["이하람", "김예시"] } };
    void (preview ? Promise.resolve(sample) : bulletinPrayerRoster()).then(result => {
      if (cancelled) return;
      if ("data" in result) {
        const roster = result.data;
        const settings = { ...roster, start: roster.start || (validAnnouncementDate(date) ? upcomingSunday(date) : "") };
        setSaved(settings);
        setStart(settings.start);
        setText(settings.names.join("\n"));
      } else setSaved(null);
    }).catch(() => { if (!cancelled) setSaved(null); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [date, preview, reload]);

  async function save() {
    if (busy || !saved || !dirty) return;
    if (!validPrayerRoster(draft)) return setMessage("bulletinRosterInvalid");
    if (!draft.names.length && !confirm(t("bulletinRosterConfirm"))) return;
    setBusy(true);
    try {
      const result = preview ? { data: draft } : await bulletinPrayerRoster(draft);
      if ("error" in result) {
        setMessage(result.error === "conflict" ? "bulletinRosterConflict" : "bulletinRosterError");
        return;
      }
      setSaved(result.data);
      setText(result.data.names.join("\n"));
      onSaved(prayerDefaults(date, result.data).current ?? "");
      setMessage("bulletinRosterSaved");
    } catch { setMessage("bulletinRosterError"); }
    finally { setBusy(false); }
  }

  useEffect(() => { onDirty(dirty || busy); }, [dirty, busy, onDirty]);
  const planned = prayerDefaults(date, draft);
  const conflict = message === "bulletinRosterConflict";
  return <fieldset className={styles.rotation} disabled={disabled || busy}>
    <legend>{t("bulletinRosterTitle")}</legend>
    {saved && <>
        <small>{t("bulletinRosterHint")}</small>
        <label>{t("bulletinRosterStart")}<input type="date" min="2000-01-02" step={7} value={draft.start} onChange={e => setStart(e.target.value)} /></label>
        <label>{t("bulletinRosterNames")}<textarea id="bulletin-roster-names" rows={5} maxLength={12100} value={text} onChange={e => setText(e.target.value)} /></label>
        {dirty && !validPrayerRoster(draft) ? <small role="alert">{t("bulletinRosterInvalid")}</small> :
          (planned.current || planned.next) && <small>
            {t("bulletinPrayerCurrent")}: {planned.current ? <MemberNames names={planned.current} /> : "–"}
            {" · "}{t("bulletinNextPrayer")}: {planned.next ? <MemberNames names={planned.next} /> : "–"}
          </small>}
        <div className={styles.rotationTools}>
          {dirty ? <>
            <button type="button" className="secondary-button" disabled={!validPrayerRoster(draft)} onClick={save}>
              {draft.names.length ? <Save size={16} /> : <Trash2 size={16} />}{t(draft.names.length ? "bulletinRosterSave" : "bulletinRosterClear")}
            </button>
            <button type="button" className="prayer-icon-button" aria-label={t("bulletinRosterReset")} title={t("bulletinRosterReset")} onClick={() => { setStart(saved.start); setText(saved.names.join("\n")); setMessage(""); }}><RotateCcw size={16} /></button>
          </> : planned.next && <button type="button" className="secondary-button" onClick={() => onApply(planned.current ?? "", planned.next ?? "")}><RefreshCw size={16} />{t("bulletinRosterApply")}</button>}
        </div>
    </>}
    {message && <small role="status">{t(message)}</small>}
    {!saved && !busy && <small role="status">{t("bulletinRosterUnavailable")}</small>}
    {(conflict || (!saved && !busy)) && <button type="button" onClick={() => { setBusy(true); setMessage(""); setReload(value => value + 1); }}>
      <RefreshCw size={16} />{t("bulletinRosterReload")}</button>}
  </fieldset>;
}
