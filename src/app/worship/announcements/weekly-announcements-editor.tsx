"use client";

import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Copy, ExternalLink, PencilLine, Plus, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import type { AnnouncementRow, AnnouncementTemplate, WeekAnnouncements } from "@/lib/announcements";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { announcementSourceUrl } from "@/lib/bulletin-announcements";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "@/components/language-provider";
import { editWeeklyAnnouncements, searchAnnouncementTemplates } from "./actions";
import { AnnouncementFields, emptyAnnouncement, phaseLabels } from "./announcement-fields";
import { ApprovedSlides } from "./approved-slides";
import css from "./weekly-review.module.css";

type Panel = "approve" | "import" | "edit" | "remove" | "date" | "copy";
type Props = {
  slides?: boolean;
  initial: WeekAnnouncements; maxDay: string; currentDay: string;
  preview?: {
    run: typeof editWeeklyAnnouncements;
    search: typeof searchAnnouncementTemplates;
    href: (day:string)=>string;
  };
};

function reviewState(week:WeekAnnouncements, current:string):[MessageKey, MessageKey?] {
  if (week.approved) return ["adsDone","adsDoneHint"];
  if (week.day < current) return ["adsArchive","wwReadOnly"];
  if (week.day > current) return ["adsDraftOnly", !week.editor ? "wwReadOnly" : !week.rows.length ? "adsNoSheet" : "adsNextHint"];
  if (!week.revision || !week.rows.length) return ["adsBegin",week.editor ? "adsBeginHint" : "wwReadOnly"];
  if (!week.rows.some(row=>row.phase==="start")) return ["adsNeedStart","adsNeedStartHint"];
  if (week.approver && week.editor) return [week.approvedAt?"adsEditAgain":"adsReview","adsReviewHint"];
  return [week.approvedAt ? "adsEditAgain" : "adsAwait",week.editor ? "adsPass" : "adsApprovalAccess"];
}

export function WeeklyAnnouncementsEditor({initial,maxDay,currentDay,preview,slides}:Props) {
  const { t, locale } = useLanguage();
  const [week,setWeek]=useState(initial);
  const [panel,setPanel]=useState<Panel>();
  const [message,setMessage]=useState<MessageKey>();
  const [error,setError]=useState<MessageKey>();
  const [manualLink,setManualLink]=useState("");
  const [query,setQuery]=useState("");
  const [templates,setTemplates]=useState<AnnouncementTemplate[]>();
  const [index,setIndex]=useState(0);
  const [row,setRow]=useState<AnnouncementRow>(emptyAnnouncement);
  const [position,setPosition]=useState(0);
  const [pending,start]=useTransition();
  const running=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const feedback=useRef<HTMLParagraphElement>(null);
  const {day,rows,editor,approved}=week;
  const [status,hint]=reviewState(week,currentDay);
  const ready=editor && day===currentDay && !approved && !!week.revision && rows.some(item=>item.phase==="start");
  const canApprove=ready && week.approver;
  const canShare=ready && !week.approver;
  const canImport=editor && day===currentDay;
  const count=rows.length===1?t("adsOne"):t("adsCount").replace("{count}",String(rows.length));
  const source=week.source==="app"?"adsSourceApp":week.source==="sheet"?"adsSheetCopy":"adsSourceLegacy";
  const href=preview?.href ?? announcementWorkspaceHref;
  const date=new Intl.DateTimeFormat(locale,{year:"numeric",month:"long",day:"numeric",weekday:locale==="ko"?undefined:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))+(locale==="ko"?" 주일":"");
  const adding=index===rows.length;
  const converted=week.source!=="app";
  const changed=panel==="edit" && (adding || converted || position!==index || JSON.stringify(row)!==JSON.stringify(rows[index]));
  const label:Record<Panel,MessageKey>={
    approve:"adsConfirmTitle",import:rows.length?"adsImportTitle":"adsImport",date:"adsServiceDate",
    edit:adding?"adsNew":"adsNoticeEdit",remove:"adsDeleteQuestion",copy:"adsUseApp",
  };

  function open(next:Panel,at=rows.length) {
    setMessage(undefined); setError(undefined); setManualLink("");
    setIndex(at); setPosition(at); setRow(rows[at] ?? emptyAnnouncement);
    setQuery(""); setTemplates(undefined);
    setPanel(next);
    dialog.current?.showModal();
    requestAnimationFrame(()=>{
      const modal=dialog.current;
      if (!modal?.open) return;
      modal.scrollTop=0;
      modal.querySelector<HTMLElement>("h2")?.focus({preventScroll:true});
    });
  }

  function handleError(key:MessageKey) {
    setError(key);
    requestAnimationFrame(()=>feedback.current?.scrollIntoView({block:"nearest"}));
  }

  function commit(action:"approve"|"import"|"save", next=rows) {
    if (running.current || !editor || (action==="approve" && !canApprove) || (action==="import" && !canImport)) return;
    running.current=true;
    setError(undefined);
    start(async()=>{
      try {
        const run=preview?.run ?? editWeeklyAnnouncements;
        const base={day,revision:week.revision};
        const result=await run(action==="save"?{...base,action,rows:next}:{...base,action});
        if ("error" in result) {handleError(result.error);return;}
        setWeek(result.data);
        setMessage(result.message==="adsApprovalRecorded"?undefined:result.message);
        dialog.current?.close();
        requestAnimationFrame(()=>document.getElementById("ads-status")?.scrollIntoView({block:"nearest"}));
      } catch {handleError("adsOperationFailed");}
      finally {running.current=false;}
    });
  }

  function loadTemplates() {
    if (running.current) return;
    running.current=true;
    setError(undefined);
    start(async()=>{
      try {
        const result=await (preview?.search ?? searchAnnouncementTemplates)(query);
        if ("error" in result) handleError(result.error);
        else setTemplates(result.data.templates);
      } catch {handleError("adsOperationFailed");}
      finally {running.current=false;}
    });
  }

  async function copyReview() {
    const link=new URL(href(day),window.location.origin).href;
    try {await navigator.clipboard.writeText(link); setMessage("adsCopied");setManualLink("");}
    catch {setManualLink(link);setMessage("adsCopyManual");}
  }

  function arrow(step:-1|1) {
    const target=shiftWeek(day,step);
    const icon=step===1?<ChevronRight size={19} aria-hidden/>:<ChevronLeft size={19} aria-hidden/>;
    const name=t(step===1?"wwNext":"wwPrevious");
    return target>maxDay || !isSunday(target)
      ? <button disabled aria-label={name}>{icon}</button>
      : <Link href={href(target)} aria-label={name} title={name} prefetch={false}>{icon}</Link>;
  }

  function saveItem() {
    const next=rows.filter((_,i)=>i!==index);
    next.splice(position,0,row);
    commit("save",next);
  }

  const draftWarning=<>
    {converted && <p>{t("adsRevisionHint")}</p>}
    {approved && <p className={css.warning}>{t("adsRecheck")}</p>}
  </>;
  const cancel=<button type="button" disabled={pending} onClick={()=>dialog.current?.close()}>{t("adsCancel")}</button>;
  const serviceSummary=<p className={css.meta}>{date} · {count} · {t(source)}</p>;
  const approveButton=canApprove && <button className={css.primary} onClick={()=>open("approve")}>
    <Check aria-hidden size={18}/>{t("adsConfirm")}
  </button>;

  return <div className={css.workspace} lang={locale}
    data-help-mode={canApprove ? "approve" : canShare ? "share" : editor ? "edit" : undefined}>
    {preview && <small>{t("adsDemo")}</small>}
    <header className={css.header}>
      <h1>{t("adsWorkspace")}</h1>
      <nav className={css.date} aria-label={t("adsServiceDate")}>
        {arrow(-1)}
        <button type="button" aria-label={t("adsServiceDate")+" · "+date} onClick={()=>open("date")}><time dateTime={day}>{date}</time></button>
        {arrow(1)}
      </nav>
    </header>
    <section className={css.summary} aria-labelledby="ads-status">
      <div>
        <h2 id="ads-status">{approved?<CircleCheck size={20} aria-hidden/>:<Clock3 size={19} aria-hidden/>}{t(status)}</h2>
        {hint && <p>{t(hint)}</p>}
        {approved && week.approvedAt && <small>{t("adsApprovedTime")} · <time dateTime={week.approvedAt}>
          {new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(new Date(week.approvedAt))} PT
        </time></small>}
      </div>
      {approveButton}
      {canShare && <button className={css.primary} onClick={copyReview}><Copy size={16} aria-hidden/>{t("adsShare")}</button>}
      {canImport && !rows.length && <button className={css.primary} onClick={()=>open("import")}>{t("adsImport")}</button>}
    </section>
    {slides && !preview && approved && week.approvedAt && (
      <ApprovedSlides key={week.day + ":" + week.revision} day={week.day} revision={week.revision} />
    )}
    {message && <p id="ads-result" role="status" className={css.result}>{t(message)}</p>}
    {manualLink && <input aria-label={t("adsReviewLink")} readOnly value={manualLink} onFocus={e=>e.target.select()}/>}
    <div className={css.listHeading}>
      <h2>{t("adsSection")} <small>{count}</small></h2>
      {editor && <button onClick={()=>open("edit")} disabled={rows.length>=50}><Plus size={18} aria-hidden/>{t("adsAdd")}</button>}
    </div>
    <div className={css.toolbar}>
      <span>{t("adsSource")} · {t(source)}</span>
      <details>
        <summary>{t("adsMore")}</summary>
        <div className={css.tools}>
          {week.source && <p>{t("adsNoSync")}</p>}
          {!preview && <a href={announcementSourceUrl} target="_blank" rel="noreferrer">{t("adsShortSheet")}<ExternalLink size={14} aria-hidden/></a>}
          {canImport && rows.length>0 && <button onClick={()=>open("import")}>{t("adsImport")}</button>}
          {editor && week.source==="sheet" && <button onClick={()=>open("copy")}>{t("adsUseApp")}</button>}
          {!preview && <Link href="/worship/announcements/templates" prefetch={false}>{t("adsTemplates")}</Link>}
        </div>
      </details>
    </div>
    <ol className={css.rows}>
      {rows.map((item,i)=><li key={i}>
        <span className={css.number} aria-hidden>{String(i+1).padStart(2,"0")}</span>
        <details className={css.adEntry}>
          <summary><span><small>{t(phaseLabels[item.phase])}{item.category && " · " + item.category}</small><strong>{item.title}</strong></span></summary>
          <p>{item.body}</p>
          {item.url && <a href={item.url} target="_blank" rel="noreferrer">{t("adsOpenLink")}<ExternalLink size={14} aria-hidden /></a>}
        </details>
        {editor && <button aria-label={t("adsEdit")+" "+(i+1)+" · "+item.title} onClick={()=>open("edit",i)}>
          <PencilLine size={16} aria-hidden/><span>{t("adsEdit")}</span>
        </button>}
      </li>)}
    </ol>
    {!rows.length && <p className={css.empty}>{t("adsEmpty")}</p>}
    {canApprove && rows.length>2 && <div className={css.footer}>{serviceSummary}{approveButton}</div>}

    <dialog ref={dialog} className={css.dialog} aria-labelledby="ads-dialog-title"
      onCancel={e=>{if (running.current) e.preventDefault();}} onClose={()=>setPanel(undefined)}>
      {panel && <>
        <header><h2 id="ads-dialog-title" tabIndex={-1}>{t(label[panel])}</h2>
          <button aria-label={t("adsClose")} disabled={pending} onClick={()=>dialog.current?.close()}><X size={21} aria-hidden/></button>
        </header>
        {panel==="date" ? <form onSubmit={e=>{
          e.preventDefault();
          const selected=String(new FormData(e.currentTarget).get("date"));
          if (!isSunday(selected) || selected>maxDay) {handleError("adsPickSunday");return;}
          window.location.assign(href(selected));
        }}>
          <label>{t("adsPickSunday")}<input name="date" type="date" min="2000-01-02" step={7} max={maxDay} defaultValue={day} required/></label>
          <div className={css.buttons}><Link href={href(currentDay)} onClick={()=>dialog.current?.close()} prefetch={false}>{t("wwCurrent")}</Link><button type="submit" className={css.primary}>{t("adsDateOpen")}</button></div>
        </form> : <>
          {serviceSummary}
          {panel==="approve" && canApprove && <>
            <p>{t("adsImpact")}</p>
            <div className={css.buttons}>{cancel}<button className={css.primary} disabled={pending} onClick={()=>commit("approve")}>{t("adsApprove")}</button></div>
          </>}
          {panel==="import" && canImport && <>
            <p>{t(rows.length?"adsImportHint":"adsNoSync")}</p>
            {approved && <p className={css.warning}>{t("adsRecheck")}</p>}
            <div className={css.buttons}>{cancel}<button className={css.primary} disabled={pending} onClick={()=>commit("import")}>{t(rows.length?"adsImportConfirm":"adsImport")}</button></div>
          </>}
          {panel==="copy" && <>{draftWarning}<div className={css.buttons}>{cancel}<button className={css.primary} disabled={pending} onClick={()=>commit("save")}>{t("adsAppCopy")}</button></div></>}
          {panel==="remove" && <>
            <strong>{rows[index]?.title}</strong><p>{t("adsRemoveHint")}</p>{draftWarning}
            <div className={css.buttons}><button disabled={pending} onClick={()=>setPanel("edit")}>{t("adsCancel")}</button>
              <button className={css.primary} disabled={pending} onClick={()=>commit("save",rows.filter((_,at)=>index!==at))}>{t("adsDeleteNow")}</button></div>
          </>}
          {panel==="edit" && <>
            {adding && <details className={css.templates}>
              <summary>{t("adsUseSaved")}</summary>
              <form onSubmit={e=>{e.preventDefault();loadTemplates();}}>
                <input aria-label={t("adsSearch")} placeholder={t("adsSearch")} maxLength={120} value={query} onChange={e=>setQuery(e.target.value)}/>
                <button disabled={pending} type="submit">{t("adsSearchButton")}</button>
              </form>
              {templates?.length===0 && <p>{t("adsNoTemplates")}</p>}
              {templates?.map(({id,row_data:item})=><button key={id} disabled={pending} onClick={e=>{
                setRow({...item}); const picker=e.currentTarget.closest("details");
                picker?.removeAttribute("open"); picker?.querySelector("summary")?.focus();
              }}>{item.title}{item.category && " · "+item.category}</button>)}
            </details>}
            <form className={css.itemForm} onSubmit={e=>{e.preventDefault();if(changed)saveItem();}}>
              <AnnouncementFields row={row} disabled={pending} change={setRow}/>
              <label>{t("adsPosition")}<select disabled={pending} value={position} onChange={e=>setPosition(Number(e.target.value))}>
                {Array.from({length:rows.length+Number(adding)},(_,i)=><option key={i} value={i}>{i+1}</option>)}
              </select></label>
              {draftWarning}
              <div className={css.buttons}>
                {!adding && <button type="button" className={css.remove} disabled={pending} onClick={()=>{setError(undefined);setPanel("remove");dialog.current?.scrollTo(0,0);}}>{t("adsRemove")}</button>}
                {cancel}<button type="submit" disabled={pending || !changed} className={css.primary}>{t("adsDraft")}</button>
              </div>
            </form>
          </>}
        </>}
        {pending && <p role="status">{t("adsBusy")}</p>}
        {error && <p className={css.warning} ref={feedback} role="alert">{t(error)}</p>}
      </>}
    </dialog>
  </div>;
}
