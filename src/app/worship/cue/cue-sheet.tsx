"use client";

import { PageShare } from "@/components/prayer-share";

import { TitleHelp } from "@/components/page-help-button";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Mic, Monitor, Pencil } from "lucide-react";
import { formatClockTime } from "@/lib/clock-time";
import { useLanguage } from "@/components/language-provider";
import { startVisiblePolling } from "@/lib/visible-polling";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { cueHref, worshipHref, worshipTeams, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { worshipCues, worshipCueFocus, worshipCueGaps, worshipCuePeople, worshipCueRoles, type CueSources } from "@/lib/worship-cue";
import { cueShareText } from "@/lib/content-share-text";
import { PrayerPrepLink } from "@/components/prayer-prep-link";
import { readCue } from "./actions";
import { CueEditor } from "./cue-editor";
import board from "../worship.module.css";
import css from "./cue.module.css";

function NoticeList({ rows, other=false }: {rows: CueSources["ads"]; other?: boolean}) {
  const { t } = useLanguage();
  if (!rows?.length) return null;
  return <details className={css.notices}>
    <summary>{t(other ? "cueOther" : "cueAdsList")} · {rows.length}<ChevronDown size={16} aria-hidden /></summary>
    <ol>{rows.map((notice,i)=><li key={i}>
      <strong>{notice.title}</strong><p>{notice.body}</p>
      {notice.url?.startsWith("https://") && <a href={notice.url} target="_blank" rel="noopener noreferrer">{t("bulletinCalendarLink")}</a>}
    </li>)}</ol>
  </details>;
}

export function CueSheet({ initial, preview, canEditPrayer }: {initial: CueSources; canEditPrayer?: boolean; preview?: WorshipPreviewParams}) {
  const { t, locale } = useLanguage();
  const [data,setData] = useState(initial);
  const [failed,setFailed] = useState(false);
  const [focusValue,setFocusValue] = useState<string>();
  const [editing,setEditing] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [saved,setSaved] = useState(false);
  const {day,current,early,team,cueSettings} = data;
  const beforeNavigate = (event: { preventDefault: () => void }) => {
    if (dirty && !window.confirm(t("wwDiscard"))) event.preventDefault();
  };
  useEffect(()=>{
    if (preview || editing || day < current) return;
    let disposed = false;
    const stop = startVisiblePolling(async()=>{
      if (disposed || !navigator.onLine) return 60_000;
      const result = await readCue(day).catch(()=>"failed" as const);
      if (disposed) return null;
      if (result==="failed") { setFailed(true); return 120_000; }
      if (result==="denied" || result==="locked" || result.current!==current) {
        window.location.replace(result==="denied" ? "/" : cueHref());
        return null;
      }
      setFailed(false);
      setData(result);
      return 60_000;
    },60_000);
    return ()=>{ disposed=true; stop(); };
  },[day,current,preview,editing]);
  const previous=shiftWeek(day,-1), next=shiftWeek(day,1);
  const cues=worshipCues(data);
  const clock = (value?: string) => formatClockTime(value, locale, "cue");
  const focus = worshipCueFocus(cues, focusValue ?? (team ? "role:" + team : ""));
  const people = worshipCuePeople(cues);
  const firstCue = focus && cues.find(cue => focus.primary.has(cue.title));
  const gaps = worshipCueGaps(data, cues).filter(gap => !focus || focus.gaps.has(gap));
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    month:"long",day:"numeric",weekday:"short",timeZone:"UTC",...(day.slice(0,4)!==current.slice(0,4) && {year:"numeric"}),
  }).format(new Date(day));
  return <section data-pwa-managed data-pwa-blocked={editing || dirty} className={`${board.board} ${css.sheet}`} lang={locale}>
    <nav className={board.workspaceNav}>
      <Link href={worshipHref({team},day,preview)} prefetch={false} onNavigate={beforeNavigate}><ArrowLeft size={16} aria-hidden />
        {t(team ? worshipTeams[team].title : "wwBackToBoard")}</Link>
      {day!==current && <Link prefetch={false} href={cueHref(current,preview)} onNavigate={beforeNavigate}>{t("wwCurrent")}</Link>}
    </nav>
    <div data-help-row className={board.workspaceHeader}>
      <h1>{t("cueTitle")}<TitleHelp /></h1>
      <div className={board.date}>
        {isSunday(previous) && <Link className={board.icon} href={cueHref(previous,preview)} aria-label={t("wwPrevious")} prefetch={false} onNavigate={beforeNavigate}><ChevronLeft size={18}/></Link>}
        <time dateTime={day}>{date}</time>
        {(next<=current || (early && next===shiftWeek(current,1))) && isSunday(next)
          ? <Link className={board.icon} href={cueHref(next,preview)} aria-label={t("wwNext")} prefetch={false} onNavigate={beforeNavigate}><ChevronRight size={18}/></Link>
          : <span className={board.icon}/>}
      </div>
    </div>
    <div className={css.meta}>
      <small>{preview && t("wwDemo")+" · "}{t("cuePT")}{cues.length > 0 && " · "+clock(cues[0].start)+" – "+clock(cues.at(-1)?.end)}
        {data.draft && " · "+t("cueDraft")}{!data.time && !cueSettings?.edits.time && " · "+t("cueDefault")}</small>
      {!editing && !preview && <PageShare labelled title={t("cueTitle")} description={t("shareInternal")} text={cueShareText(data,cues,t,clock)} buildLink={origin=>new URL(cueHref(day),origin).href} />}
      {cueSettings?.editable && !editing && <button className="secondary-button" type="button"
        onClick={() => { setSaved(false); setEditing(true); }}><Pencil size={16} aria-hidden />{t("cueEdit")}</button>}
    </div>
    {saved && <p role="status">{t("cueEditSaved")}</p>}
    {editing && cueSettings ? <CueEditor source={data} settings={cueSettings} preview={!!preview}
      onDirty={() => setDirty(true)}
      onCancel={() => {
        if (dirty && !window.confirm(t("wwDiscard"))) return;
        setDirty(false);
        setEditing(false);
      }}
      onSave={next => {
        setData(previous => ({ ...previous, cueSettings: next }));
        setDirty(false);
        setEditing(false);
        setSaved(true);
      }} /> : <>
    <section className={css.focus} aria-label={t("cueFocus")}>
      <div className={css.focusControls}>
        <label>
          <span>{t("cueFocus")}</span>
          <select value={focus?.value ?? ""} onChange={event => setFocusValue(event.target.value)}>
            <option value="">{t("cueFocusAll")}</option>
            {people.length > 0 && <optgroup label={t("cueFocusPeople")}>
              {people.map(person => <option key={person} value={"person:" + person}>{person}</option>)}
            </optgroup>}
            <optgroup label={t("cueFocusRoles")}>
              {Object.entries(worshipCueRoles).map(([key, role]) =>
                <option key={key} value={"role:" + key}>{t(role.label)}</option>)}
            </optgroup>
          </select>
        </label>
        {firstCue && <a className={css.focusJump} href={"#worship-" + firstCue.title}>
          <ChevronDown size={16} aria-hidden />{t("cueFocusFirst")} · {clock(firstCue.start)}
        </a>}
      </div>
      {focus && <div className={css.focusGuide} aria-live="polite">
        <h2>{t("cueFocusGuide")}</h2>
        {focus.guides.length === 1 ? <p>{cueSettings?.edits.guides?.[focus.guides[0]] ?? t(focus.guides[0])}</p>
          : <ul>{focus.guides.map(guide => <li key={guide}>{cueSettings?.edits.guides?.[guide] ?? t(guide)}</li>)}</ul>}
      </div>}
    </section>
    {gaps.length > 0 && <section className={css.gaps} aria-labelledby="worship-cue-gaps">
      <h2 id="worship-cue-gaps"><CircleAlert size={16} aria-hidden />{t("cueMissing")}</h2>
      <ul>{gaps.map(gap => <li key={gap}>{t(gap)}</li>)}</ul>
    </section>}
    {failed && <p role="status">{t("wwRefreshFailed")}</p>}
    <p className={css.legend}><Mic aria-hidden size={15}/>{t("cueMicRoles")}</p>
    <div className={css.columns} aria-hidden>
      <span>{t("cueTime")}</span><span>{t("cueRun")}</span><span>{t("cuePerson")}</span>
      <span>{t("cueMic")}</span><span>{t("cueScreen")}</span><span>{t("cueNote")}</span>
    </div>
    <ol className={css.timeline} aria-label={t("cueRun")}>
      {cues.map(cue => {
        const primary = focus?.primary.has(cue.title);
        const preparation = !primary && focus?.preparation.has(cue.title);
        return <li className={css.row} key={cue.id} id={"worship-" + (cue.label === undefined ? cue.title : cue.id)} tabIndex={-1}
          data-focus={primary ? "primary" : preparation ? "preparation" : undefined}>
          <div className={css.time}>
            <time dateTime={cue.start}>{clock(cue.start)}</time>
            {cue.seconds>0 && <small>{cue.runtime}</small>}
          </div>
          <div className={css.content}>
            <h2>{cue.label || t(cue.title)}</h2>
            {(primary || preparation) && <span className={css.focusLabel}>{t(primary ? "cueFocusPrimary" : "cueFocusPreparation")}</span>}
            {cue.title!=="cuePrepare" && cue.lines?.map((line,i)=><div key={i}>{cue.title==="cuePraise" && (i+1)+". "}{line}</div>)}
            {cue.waiting === "cueRestricted" && <small>{t(cue.waiting)}</small>}
          </div>
          <div className={css.owner}>{cue.title === "cuePrayer" && canEditPrayer && day >= current && !team
            ? <PrayerPrepLink day={day} preview={preview} name={cue.owner || t("dutyEmpty")} />
            : cue.team ? t(cue.team) : cue.owner}</div>
          <div className={css.gear}>
            {cue.mic && <span><Mic size={14} aria-label={t("cueMic")}/>{cue.mic}</span>}
            {(cue.screenText || cue.screen) && <span className={css.screen}><Monitor size={14} aria-label={t("cueScreen")}/>
              {cue.screenText ?? (cue.screen && t(cue.screen))}</span>}
          </div>
          {(cue.noteText || cue.note) && <div className={css.note}>
            {cue.noteText ?? (cue.note && t(cue.note).replace("{timer}",clock(cue.lines?.[0])).replace("{stage}",clock(cue.lines?.[1])))}
          </div>}
          <NoticeList rows={cue.notices} />
        </li>;
      })}
    </ol>
    {cues.length === 0 && <p className={css.emptyCue}>{t("cueEmptyOrder")}</p>}
    <NoticeList rows={data.ads?.filter(a=>a.phase==="other")} other />
    </>}
  </section>;
}
