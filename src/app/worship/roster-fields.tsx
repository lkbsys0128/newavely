"use client";

import { useState, type ClipboardEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { normalizeRoster, type Host } from "@/lib/worship-mc";
import { appendRoster, rosterSuggestions, type RosterCandidate, type RosterKey } from "@/lib/worship-rosters";
import type { Notice } from "@/lib/worship-materials";
import { readClosingNames } from "./script-rosters";
import css from "./worship.module.css";

const labels = { birthdays: "mcBirth", guests: "mcGuests", graduates: "mcGraduates", readers: "mcReaders" } as const;
type Props = {
  host: Host; update: (values: Partial<Host>) => void;
  day: string; digest?: string; basis: string; rows?: Notice[];
  setBusy: (busy: boolean) => void;
};

export function RosterFields({host, update, day, digest, basis, rows, setBusy}: Props) {
  const { t } = useLanguage();
  const [candidates, setCandidates] = useState<RosterCandidate[]>([]);
  const [selection, setSelection] = useState<number[]>([]);
  const [status, setStatus] = useState<MessageKey>();
  async function suggest() {
    if (!digest) return;
    setBusy(true);
    setStatus("mcLoadingNames");
    setSelection([]);
    setCandidates([]);
    try {
      const result = rows ? { candidates: rosterSuggestions(rows) } : await readClosingNames(day, digest, basis);
      if ("error" in result) { setStatus(result.error); return; }
      setCandidates(result.candidates);
      setStatus(result.candidates.length ? undefined : "mcNoNames");
    } catch { setStatus("wwError"); }
    finally { setBusy(false); }
  }
  function apply() {
    const patch = appendRoster(host, candidates.filter((_, i) => selection.includes(i)));
    if (Object.values(patch).some(value => value.length > 500)) { setStatus("mcNamesLong"); return; }
    if (Object.keys(patch).length) update(patch);
    setCandidates([]);
    setSelection([]);
    setStatus(Object.keys(patch).length ? "mcNamesApplied" : "syncNoChanges");
  }
  function paste(event: ClipboardEvent<HTMLInputElement>, key: RosterKey) {
    const raw = event.clipboardData.getData("text/plain");
    if (!raw) return;
    event.preventDefault();
    const el = event.currentTarget;
    const left = el.value.slice(0, el.selectionStart ?? el.value.length);
    const right = el.value.slice(el.selectionEnd ?? el.value.length);
    const next = normalizeRoster([left, raw, right].filter(Boolean).join(","));
    if (next.length > 500) { setStatus("mcNamesLong"); return; }
    setStatus(undefined);
    update({[key]: next});
  }
  function field(key: RosterKey) {
    return <label>{t(labels[key])}
      <input value={host[key]} maxLength={500} autoComplete="off" onPaste={event=>paste(event,key)}
        onChange={event=>{setStatus(undefined);update({[key]:event.target.value});}} />
    </label>;
  }
  return <div className={css.hostFields}>
    <small>{t("mcNamesHint")}</small>
    {digest && <div>
      <button type="button" className={css.hostAction} onClick={suggest}>{t("mcFindNames")}</button>
      {candidates.length > 0 && <div className={css.mcInset}>
        <small>{t("mcPickNames")}</small>
        {candidates.map(({key, name},i)=><label key={key+name} className={css.check}>
          <input type="checkbox" checked={selection.includes(i)}
            onChange={e=>setSelection(e.target.checked ? [...selection,i] : selection.filter(j=>j!==i))} />
          {t(labels[key])} · {name}
        </label>)}
        <div className={css.tools}>
          <button type="button" className={css.hostAction} onClick={()=>{setCandidates([]);setStatus(undefined);}}>{t("wwCancel")}</button>
          <button type="button" className={css.save} disabled={!selection.length} onClick={apply}>{t("mcAddNames")} ({selection.length})</button>
        </div>
      </div>}
    </div>}
    {status && <small role="status">{t(status)}</small>}
    {field("birthdays")}{field("guests")}{field("graduates")}
    <label>{t("mcRange")}<input value={host.range} maxLength={500} onChange={e=>update({range:e.target.value})}/></label>
    {field("readers")}
    <label className={css.check}><input type="checkbox" checked={host.prayer} onChange={e=>update({prayer:e.target.checked})}/>{t("mcPray")}</label>
  </div>;
}
