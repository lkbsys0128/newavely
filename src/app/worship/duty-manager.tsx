"use client";

import { useState, useTransition } from "react";
import { ChevronDown, UserRoundCheck, Search } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { labels, shiftWeek, steps, type Step } from "@/lib/weekly-worship";
import type { Candidate, Slot } from "@/lib/worship-duties";
import { readDutyRoster, searchDutyMembers, setDuty } from "./duty-actions";
import css from "./duties.module.css";

const examples = [
  { id: "sample-1", name: "김예시", community: "나눔순" },
  { id: "sample-2", name: "이하람", community: "기쁨순" },
];
const display = (p: Pick<Candidate,"name"|"community">) => [p.name,p.community].filter(Boolean).join(" · ");

export function DutyManager({ current, day, initial, preview }: {
  current: string; day: string; initial: Slot[] | null; preview: boolean;
}) {
  const { t, locale } = useLanguage();
  const [slots, setSlots] = useState<Slot[] | null>(() => preview ? [
    { day, task: "music", name: "이하람", community: "기쁨순", eligible: true, token: "sample" },
  ] : initial);
  const [task, setTask] = useState<Step>("script");
  const [start, setStart] = useState(day);
  const [end, setEnd] = useState(day);
  const [name, setName] = useState("");
  const [results, setResults] = useState<Candidate[]>();
  const [selected, setSelected] = useState<Candidate>();
  const [removing, setRemoving] = useState(false);
  const [message,setMessage] = useState<MessageKey>();
  const [pending,run] = useTransition();
  const dates = Array.from({length:52}, (_,i) => shiftWeek(current,i));
  const weeks = dates.slice(dates.indexOf(start),dates.indexOf(end)+1);
  const matches = (s: Slot) => s.task === task && weeks.includes(s.day);
  const affected = slots?.filter(matches) ?? [];
  const today = slots?.filter(s => s.day === day && s.eligible) ?? [];
  const dutyName = (step:Step) => t(step === "script" ? "wwMC" : labels[step][0]);
  const short = (d:string) => d.slice(5).replace("-", "/");
  const interval = start === end ? start : start+" – "+end;
  function reset() {
    setSelected(undefined);setResults(undefined);setName("");setRemoving(false);setMessage(undefined);
  }
  function search() {
    if (!name.trim() || pending) return;
    setSelected(undefined);setRemoving(false);setMessage(undefined);
    run(async () => {
      try {
        const people = preview ? examples.filter(p => p.name.includes(name.trim())) : await searchDutyMembers(name);
        setResults(people ?? undefined);
        if (!people) setMessage("wwError");
      } catch { setMessage("wwError"); }
    });
  }
  function save() {
    if (pending || !slots || (!selected && !removing)) return;
    run(async () => {
      try {
        if (preview) {
          const next = slots.filter(s => !matches(s));
          if (selected) for (const date of weeks) next.push({day:date, task, token:date, name:selected.name,
            community:selected.community, eligible:true});
          setSlots(next.sort((a,b)=>a.day.localeCompare(b.day)));
          reset();setMessage("dutyPreview");
          return;
        }
        const result = await setDuty({task,day:start,weeks:weeks.length,member:selected?.id ?? null,
          expected:affected.map(s=>s.token)});
        if (result === "wwSaved" || result === "wwConflict") {
          reset();
          setSlots(await readDutyRoster());
        }
        setMessage(result);
      } catch { setMessage("wwError"); }
    });
  }

  return <details className={css.manager}>
    <summary><UserRoundCheck size={19} aria-hidden/><strong>{t("dutyTitle")}</strong>
      <small>{today.length} / {steps.length}</small><ChevronDown size={17} aria-hidden/></summary>
    {!slots ? <p role="alert">{t("wwError")}</p> : <>
      <p>{t("dutyHint")}</p>
      <fieldset disabled={pending} className={css.fields}>
        <div className={css.dates}>
          <label>{t("dutyFirst")}<select value={start} onChange={e=>{
            setStart(e.target.value);setEnd(e.target.value);reset();
          }}>{dates.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
          <label>{t("dutyLast")}<select value={end} onChange={e=>{
            setEnd(e.target.value);setRemoving(false);setMessage(undefined);
          }}>{dates.filter(d=>d>=start).map(d=><option key={d} value={d}>{d}</option>)}</select></label>
        </div>
        <div className={css.tasks} role="group" aria-label={t("dutyTask")}>
          {(["script",...steps.filter(s=>s!=="script")] as const).map(s=>{
            const row = slots.find(r=>r.day===start && r.task===s);
            return <button key={s} type="button" aria-pressed={s===task} onClick={()=>{setTask(s);reset();}}>
              <span>{dutyName(s)}</span><span>{row ? display(row)+(row.eligible?"":" · "+t("dutyInactive")) : t("dutyEmpty")}</span>
            </button>;
          })}
        </div>
        <strong>{dutyName(task)} · {short(start)}{end!==start && " – "+short(end)} · {weeks.length}{locale==="ko"?"주":weeks.length===1?" week":" weeks"}</strong>
        {task==="script" && <p>{t("dutyHostHint")}</p>}
        {affected.length>0 && <div className={css.existing}>
          <small>{t("dutyReplace")}</small>
          <p>{affected.map(s=>short(s.day)+" "+s.name).join(" · ")}</p>
          <button type="button" onClick={()=>{reset();setRemoving(true);}}>{t("dutyRemove")}</button>
        </div>}
        {!removing && <form className={css.search} onSubmit={e=>{e.preventDefault();search();}}>
          <label>{t("dutyFind")}<input type="search" value={name} maxLength={60} autoComplete="off"
            placeholder={preview?"김예시":t("wwName")} onChange={e=>{reset();setName(e.target.value);}}/></label>
          <button type="submit" disabled={!name.trim()}><Search size={16} aria-hidden/>{t("dutySearch")}</button>
        </form>}
        {results && !results.length && <p role="status">{t("dutyNoMatch")}</p>}
        {results && results.length>0 && <div className={css.results}>
          {results.map(p=><button type="button" key={p.id} aria-pressed={selected?.id===p.id}
            onClick={()=>setSelected(p)}>{display(p)}{results.filter(x=>display(x)===display(p)).length>1 && " · "+p.id.slice(0,6)}</button>)}
        </div>}
        {(selected || removing) && <div className={css.confirm}>
          <strong>{dutyName(task)} · {selected ? display(selected) : t("dutyRemove")}</strong>
          <p>{interval}</p>
          <div><button type="button" onClick={reset}>{t("wwCancel")}</button>
          <button type="button" className={css.save} onClick={save}>{t(removing ? "dutyConfirmRemove" :
            affected.length ? "dutyConfirmReplace" : "dutySave")}</button></div>
        </div>}
      </fieldset>
      {message && <p role="status">{t(message)}</p>}
      {slots.some(s=>s.day>day) && <details className={css.upcoming}>
        <summary>{t("dutyFuture")}</summary>
        {slots.filter(s=>s.day>day).map(s=><button type="button" key={s.day+s.task} disabled={pending}
          onClick={e=>{reset();setTask(s.task);setStart(s.day);setEnd(s.day);
            e.currentTarget.closest("details")?.parentElement?.scrollIntoView({block:"start"});}}>
          {s.day} · {dutyName(s.task)} · {display(s)}{!s.eligible && " · "+t("dutyInactive")}</button>)}
      </details>}
    </>}
  </details>;
}
