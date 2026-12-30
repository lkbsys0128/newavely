"use client";

import { ChevronDown, Save } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { formatClockTime } from "@/lib/clock-time";
import { worshipCues, worshipCueRoles, type CueEdits, type CueRowEdit, type CueSettings, type CueSources } from "@/lib/worship-cue";
import { saveCueSettings } from "./actions";
import css from "./cue.module.css";

const errors = {
  invalid: "cueEditInvalid",
  conflict: "cueEditConflict",
  denied: "cueEditDenied",
  failed: "wwError",
} as const;

function duration(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function CueEditor({ source, settings, preview, onDirty, onCancel, onSave }: {
  source: CueSources;
  settings: CueSettings;
  preview: boolean;
  onDirty: () => void;
  onCancel: () => void;
  onSave: (result: CueSettings) => void;
}) {
  const { t, locale } = useLanguage();
  const [pending, start] = useTransition();
  const [error, setError] = useState<keyof typeof errors>();
  const defaults = worshipCues({ ...source, cueSettings: undefined });
  const current = worshipCues(source);
  const { edits } = settings;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const draft: CueEdits = {};
    const time = value("time");
    if (time) draft.time = time;
    const rows: Record<string, CueRowEdit> = { ...edits.rows };
    for (const cue of defaults) {
      const entry: CueRowEdit = {};
      const rawDuration = value(cue.title + ":seconds");
      if (rawDuration) {
        if (!/^(?:[0-5]?[0-9]:[0-5][0-9]|60:00)$/.test(rawDuration)) {
          setError("invalid");
          return;
        }
        const [minutes, seconds] = rawDuration.split(":").map(Number);
        entry.seconds = minutes * 60 + seconds;
      }
      for (const field of ["mic", "screen", "note"] as const) {
        const text = value(cue.title + ":" + field);
        if (text) entry[field] = text;
      }
      if (Object.keys(entry).length) rows[cue.title] = entry;
      else delete rows[cue.title];
    }
    if (Object.keys(rows).length) draft.rows = rows;
    const guides: Record<string, string> = {};
    for (const { guide } of Object.values(worshipCueRoles)) {
      const text = value(guide);
      if (text) guides[guide] = text;
    }
    if (Object.keys(guides).length) draft.guides = guides;

    setError(undefined);
    start(async () => {
      try {
        const result = preview
          ? { version: settings.version + 1, edits: draft, editable: true }
          : await saveCueSettings({ day: source.day, version: settings.version, edits: draft });
        if (typeof result === "string") setError(result);
        else onSave(result);
      } catch {
        setError("failed");
      }
    });
  }

  return <form className={css.editor} onChange={onDirty} onSubmit={submit} aria-labelledby="cue-editor-title">
    <h2 id="cue-editor-title">{t("cueEdit")}</h2>
    <p>{t("cueEditScope")}</p>
    <fieldset disabled={pending}>
      <label className={css.editStart}>
        <span>{t("cueEditStart")}</span>
        <input name="time" type="time" defaultValue={edits.time ?? ""} />
        <small>{t("cueEditDefault").replace("{value}", formatClockTime(source.time || "14:00", locale, "cue"))}</small>
      </label>
      {defaults.map((cue, index) => {
        const row = edits.rows?.[cue.title];
        return <details className={css.editRow} key={cue.title}>
          <summary>
            <span>{t(cue.title)}</span>
            <time dateTime={current[index].start}>{formatClockTime(current[index].start, locale, "cue")}</time>
            <ChevronDown size={16} aria-hidden />
          </summary>
          <div className={css.editFields}>
            {cue.seconds > 0 && <label>
              {t("cueEditDuration")}
              <input name={cue.title + ":seconds"} placeholder={duration(cue.seconds)} maxLength={5}
                defaultValue={row?.seconds === undefined ? "" : duration(row.seconds)} />
            </label>}
            <label>{t("cueMic")}
              <input name={cue.title + ":mic"} maxLength={80} placeholder={cue.mic} defaultValue={row?.mic} />
            </label>
            <label>{t("cueScreen")}
              <input name={cue.title + ":screen"} maxLength={120} placeholder={cue.screen && t(cue.screen)} defaultValue={row?.screen} />
            </label>
            <label className={css.editWide}>{t("cueNote")}
              <textarea name={cue.title + ":note"} rows={2} maxLength={500} defaultValue={row?.note} />
            </label>
          </div>
        </details>;
      })}
      <details className={css.editRow}>
        <summary><span>{t("cueFocusGuide")}</span><ChevronDown size={16} aria-hidden /></summary>
        <div className={css.editFields}>
          {Object.values(worshipCueRoles).map(({ guide, label }) => <label className={css.editWide} key={guide}>
            {t(label)}
            <textarea name={guide} rows={2} maxLength={500} placeholder={t(guide)} defaultValue={edits.guides?.[guide]} />
          </label>)}
        </div>
      </details>
      {error && <p role="alert">{t(errors[error])}</p>}
      <div className={css.editActions}>
        <button type="button" className="secondary-button" onClick={onCancel}>{t("worshipMusicCancel")}</button>
        <button type="submit" className="primary-button"><Save size={16} aria-hidden />{t(pending ? "cueEditSaving" : "cueEditSave")}</button>
      </div>
    </fieldset>
  </form>;
}
