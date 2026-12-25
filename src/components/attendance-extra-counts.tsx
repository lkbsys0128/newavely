"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { Minus, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import css from "./attendance-overview.module.css";

type Values = { visitorCount: number; newFamilyCount: number; note: string };

export function AttendanceExtraCounts({ date, values, action, pending, hasSavedCount, feedback }: {
  date: string;
  values: Values;
  action: (data: FormData) => void;
  pending: boolean;
  hasSavedCount: boolean;
  feedback: ReactNode;
}) {
  const { t } = useLanguage();
  const noteHintId = useId();
  const [visitors, setVisitors] = useState(String(values.visitorCount));
  const [newFamily, setNewFamily] = useState(String(values.newFamilyCount));
  const [note, setNote] = useState(values.note);
  const dirty = Number(visitors) !== values.visitorCount || Number(newFamily) !== values.newFamilyCount || note.trim() !== values.note.trim();
  const status = pending ? t("atSaving") : dirty ? t("atUnsaved") : hasSavedCount ? t("atSaved") : "";
  const fields = [
    { name: "visitorCount", label: t("atVisitors"), value: visitors, set: setVisitors },
    { name: "newFamilyCount", label: t("atNewFamily"), value: newFamily, set: setNewFamily },
  ] as const;
  return <form className={`attendance-extra-form ${css.extraForm}`} action={action} aria-busy={pending}>
    <input type="hidden" name="eventDate" value={date} />
    {fields.map(({ name, label, value, set }) => <div key={name} className={css.counter}>
      <label htmlFor={`attendance-extra-${name}`}>{label}</label>
      <div className={css.stepper}>
        <button type="button" aria-label={label + " · " + t("atDecrease")} disabled={pending || Number(value) <= 0}
          onClick={() => set(String(Math.min(9999, Math.max(0, Number(value) - 1))))}><Minus aria-hidden size={17} /></button>
        <input id={`attendance-extra-${name}`} name={name} type="number" min={0} max={9999} step={1} inputMode="numeric" value={value}
          readOnly={pending} onChange={(event) => set(event.target.value)} />
        <button type="button" aria-label={label + " · " + t("atIncrease")} disabled={pending || Number(value) >= 9999}
          onClick={() => set(String(Math.max(0, Math.min(9999, Number(value) + 1))))}><Plus aria-hidden size={17} /></button>
      </div>
    </div>)}
    <p className={css.extraTotal}><span>{t("atExtraTotal")}</span><strong>{Number(visitors) + Number(newFamily)} {t("atMemberCount")}</strong></p>
    <label className={css.extraNote}>{t("atExtraNote")}
      <textarea name="note" rows={2} maxLength={500} value={note} readOnly={pending} aria-describedby={noteHintId}
        placeholder={t("atExtraNoteHint")} onChange={(event) => setNote(event.target.value)} />
    </label>
    <HealthInputHint id={noteHintId} />
    <div className={css.extraActions}>
      <p role="status">{status}</p>
      <button type="submit" className="primary-button" disabled={pending || (hasSavedCount && !dirty)}>{t("atExtraSave")}</button>
    </div>
    {feedback}
  </form>;
}
