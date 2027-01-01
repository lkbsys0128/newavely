"use client";

import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";

import { PageShare } from "@/components/prayer-share";

import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { ArrowDownUp, ArrowLeft, ArrowUpRight, Cake, CalendarCheck, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3, ExternalLink, Files, PencilLine, Plus, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import type { AnnouncementRow, AnnouncementTemplate, ArchivedAnnouncement, WeekAnnouncements } from "@/lib/announcements";
import { mergeAnnouncementTemplates, type AnnouncementArchive } from "@/lib/announcement-template-library";
import { approvedAnnouncementShareText } from "@/lib/content-share-text";
import { announcementAudio } from "@/lib/announcement-audio";
import { announcementRows, announcementPhases, announcementPositions, announcementWorkspaceHref, placeAnnouncement } from "@/lib/announcements";
import { announcementSourceUrl } from "@/lib/bulletin-announcements";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "@/components/language-provider";
import { editWeeklyAnnouncements, searchAnnouncementTemplates } from "./actions";
import { isGraduationTitle, withGraduationNames } from "@/lib/new-family-graduates";
import { isBirthdayTitle, withBirthdayNames } from "@/lib/announcement-birthdays";
import { readAnnouncementBirthdays } from "./birthday-action";
import { readAnnouncementGraduates } from "./graduation-action";
import { AnnouncementFields, emptyAnnouncement, phaseLabels } from "./announcement-fields";
import { notifyAnnouncementUpdate, useAnnouncementUpdate } from "../announcement-updates";
import { readSlideSource } from "./slide-action";
import { ApprovedSlides } from "./approved-slides";
import { AnnouncementOrder } from "./announcement-order";
import { AnnouncementListEntry } from "./announcement-list-entry";
import { useEditorViewport } from "./use-editor-viewport";
import ui from "./announcement-ui.module.css";
import css from "./weekly-review.module.css";

type Panel = "approve" | "import" | "edit" | "remove" | "date" | "copy" | "order";
type Props = {
  slides?: boolean;
  openStudio?: boolean;
  teamArchive?: boolean;
  initial: WeekAnnouncements; maxDay: string; currentDay: string;
  back?: { href: string; label: MessageKey };
  preview?: {
    birthdays: typeof readAnnouncementBirthdays;
    run: typeof editWeeklyAnnouncements;
    search: typeof searchAnnouncementTemplates;
    href: (day:string)=>string;
    templatesHref: string;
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

export function WeeklyAnnouncementsEditor({initial,maxDay,currentDay,back,preview,slides,teamArchive,openStudio}:Props) {
  const { t, locale } = useLanguage();
  const [week,setWeek]=useState(initial);
  const [panel,setPanel]=useState<Panel>();
  const [message,setMessage]=useState<MessageKey>();
  const [error,setError]=useState<MessageKey>();
  const [query,setQuery]=useState("");
  const [templates,setTemplates]=useState<AnnouncementTemplate[]>();
  const [appliedQuery,setAppliedQuery]=useState("");
  const [archive,setArchive]=useState<AnnouncementArchive>();
  const [archiveError,setArchiveError]=useState(false);
  const [selectedArchive,setSelectedArchive]=useState<ArchivedAnnouncement>();
  const [archiveReviewed,setArchiveReviewed]=useState(false);
  const [imported,setImported]=useState<"graduates"|number>();
  const [index,setIndex]=useState(0);
  const [row,setRow]=useState<AnnouncementRow>(emptyAnnouncement);
  const [order,setOrder]=useState<number[]>([]);
  const [selectedPosition,setSelectedPosition]=useState<number>();
  const [pending,start]=useTransition();
  const running=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const [initialRow,setInitialRow]=useState<AnnouncementRow>(emptyAnnouncement);
  const editBody=useRef<HTMLDivElement>(null);
  useEditorViewport(dialog,editBody,panel==="edit");
  const feedback=useRef<HTMLParagraphElement>(null);
  const {day,rows,editor,approved}=week;
  const [newAds, clearUpdate]=useAnnouncementUpdate(day, !!slides && !preview);
  const [status,hint]=reviewState(week,currentDay);
  const ready=editor && day===currentDay && !approved && !!week.revision && rows.some(item=>item.phase==="start");
  const canApprove=ready && week.approver;
  const canShare=ready && !week.approver;
  const canImport=editor && day===currentDay;
  const itemCount=(n:number)=>n===1?t("adsOne"):t("adsCount").replace("{count}",String(n));
  const count=itemCount(rows.length);
  const indexedRows=rows.map((item,sourceIndex)=>({item,sourceIndex}));
  const positions=announcementPositions(rows,index,row.phase);
  const position=selectedPosition ?? (rows[index]?.phase===row.phase ? index : positions[positions.length-1]);
  const source=week.source==="app"?"adsSourceApp":week.source==="sheet"?"adsSheetCopy":"adsSourceLegacy";
  const href=preview?.href ?? announcementWorkspaceHref;
  const templatesHref = preview?.templatesHref ?? `/worship/announcements/templates?date=${day}`;
  const date=new Intl.DateTimeFormat(locale,{year:"numeric",month:"long",day:"numeric",weekday:locale==="ko"?undefined:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))+(locale==="ko"?" 주일":"");
  const adding=index===rows.length;
  const graduationIndex=rows.findIndex(item=>isGraduationTitle(item.title));
  const birthdayIndex=rows.findIndex(item=>isBirthdayTitle(item.title,day));
  const firstSundayItem=isBirthdayTitle(row.title,day) || isGraduationTitle(row.title) ||
    /새가족등록|등록새가족/.test(row.title.replace(/\s/g,""));
  const month=new Intl.DateTimeFormat(locale,{month:"long",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
  const choices=mergeAnnouncementTemplates(templates ?? [], editor ? archive : undefined, appliedQuery);
  const converted=week.source!=="app";
  const changed=panel==="edit" && (adding || converted || position!==index || JSON.stringify(row)!==JSON.stringify(rows[index]));
  const rowDirty=(panel==="edit" || panel==="remove") &&
    (JSON.stringify(row)!==JSON.stringify(initialRow) || selectedPosition !== undefined && position!==index);
  const orderDirty=panel==="order" && order.some((item,i)=>item!==positions[i]);
  const unsaved=rowDirty || orderDirty;
  useUnsavedDraftGuard(unsaved || pending, t("wwDiscard"));
  function canClose() {
    return !running.current && (!unsaved || window.confirm(t("wwDiscard")));
  }
  function closeEditor() {
    if (canClose()) dialog.current?.close();
  }
  const label:Record<Panel,MessageKey>={
    approve:"adsConfirmTitle",import:rows.length?"adsImportTitle":"adsImport",date:"adsServiceDate",
    order:"adsReorder",edit:adding?"adsNew":"adsNoticeEdit",remove:"adsDeleteQuestion",copy:"adsUseApp",
  };

  function changeRow(next: AnnouncementRow) {
    if (next.phase !== row.phase) setSelectedPosition(undefined);
    setRow(next);
  }

  function open(next:Panel,at=rows.length,phase?:AnnouncementRow["phase"]) {
    setMessage(undefined); setError(undefined);
    const nextRow=rows[at] ?? (phase ? {...emptyAnnouncement, phase} : emptyAnnouncement);
    setInitialRow(nextRow);
    setIndex(at); setSelectedPosition(undefined); setRow(nextRow);
    setQuery(""); setAppliedQuery(""); setTemplates(undefined);
    setSelectedArchive(undefined); setArchiveReviewed(false); setImported(undefined);
    if (next==="order") setOrder(announcementPositions(rows,at,rows[at].phase));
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
        if (!preview) {clearUpdate();notifyAnnouncementUpdate(day);}
        setMessage(result.message==="adsApprovalRecorded"?undefined:result.message);
        dialog.current?.close();
        requestAnimationFrame(()=>document.getElementById("ads-status")?.scrollIntoView({block:"nearest"}));
      } catch {handleError("adsOperationFailed");}
      finally {running.current=false;}
    });
  }

  function loadRoster(kind:"birthdays"|"graduates", draft:AnnouncementRow) {
    const birthday=kind==="birthdays";
    if (running.current || !editor || (!birthday && preview)) return;
    if (draft.title.trim() && !(birthday ? isBirthdayTitle(draft.title,day) : isGraduationTitle(draft.title))) return;
    running.current=true; setError(undefined); setImported(undefined);
    start(async()=>{
      try {
        const result=birthday ? await (preview?.birthdays ?? readAnnouncementBirthdays)(day) : await readAnnouncementGraduates(day);
        if ("error" in result) {handleError(result.error);return;}
        if (!result.names.length) {handleError(birthday?"adsBirthdaysEmpty":"adsGraduatesEmpty");return;}
        const updated=birthday ? withBirthdayNames(draft,day,result.names) : withGraduationNames(draft,result.names);
        if (birthday && updated.body.length>10000) {handleError("adsBirthdaysTooLong");return;}
        const next=announcementRows.element.safeParse(updated);
        if (!next.success) {handleError("adsInvalid");return;}
        changeRow(next.data);
        setImported(birthday ? result.names.length : "graduates");
      } catch {handleError("adsOperationFailed");}
      finally {running.current=false;}
    });
  }

  function openRoster(kind:"birthdays"|"graduates") {
    const existing=kind==="birthdays" ? birthdayIndex : graduationIndex;
    open("edit",existing<0 ? rows.length : existing,"end");
    loadRoster(kind,rows[existing] ?? {...emptyAnnouncement,phase:"end"});
  }

  function loadTemplates() {
    if (running.current) return;
    running.current=true;
    setError(undefined);
    start(async()=>{
      try {
        const result=await (preview?.search ?? searchAnnouncementTemplates)(query, !archive);
        if ("error" in result) {
          if (result.error === "adsWriteDenied") { setTemplates([]); setArchive(undefined); setArchiveError(false); }
          handleError(result.error);
        } else {
          setTemplates(result.data.templates); setAppliedQuery(query.trim());
          if (!result.data.editor) { setArchive(undefined); setArchiveError(false); }
          else if (result.data.archive) { setArchive(result.data.archive); setArchiveError(false); }
          else if (result.data.archiveError) setArchiveError(true);
        }
      } catch {handleError("adsOperationFailed");}
      finally {running.current=false;}
    });
  }

  function arrow(step:-1|1) {
    const target=shiftWeek(day,step);
    const icon=step===1?<ChevronRight size={19} aria-hidden/>:<ChevronLeft size={19} aria-hidden/>;
    const name=t(step===1?"wwNext":"wwPrevious");
    return target>maxDay || !isSunday(target)
      ? <button type="button" className={ui.iconAction} disabled aria-label={name}>{icon}</button>
      : <Link className={ui.iconAction} href={href(target)} aria-label={name} title={name} prefetch={false}>{icon}</Link>;
  }

  function saveItem() {
    if (selectedArchive && !archiveReviewed) return;
    commit("save",placeAnnouncement(rows,index,row,position));
  }

  function saveOrder() {
    // The source sheet can interleave sections. Only replace this section’s slots.
    const next = [...rows];
    positions.forEach((slot, i) => { next[slot] = rows[order[i]]; });
    commit("save",next);
  }

  const draftWarning=<>
    {converted && <p>{t("adsRevisionHint")}</p>}
    {approved && <p className={ui.error}>{t("adsRecheck")}</p>}
  </>;
  const cancel = <button className={ui.textAction} type="button" disabled={pending}
    onClick={closeEditor}>{t("adsCancel")}</button>;
  const panelFeedback = <>
    {pending && <p role="status">{t("adsBusy")}</p>}
    {error && <p className={ui.error} ref={feedback} role="alert">{t(error)}</p>}
  </>;
  const serviceSummary = <p className={css.meta}>{date} · {count} · {t(source)}</p>;
  const firstSundayHint = <p className={`${css.meta} ${css.firstSunday}`}>
    <CalendarDays size={16} aria-hidden /><span>{t("adsFirstSundayHint")}</span>
  </p>;
  const approveButton = canApprove && <button type="button" className={ui.action} onClick={() => open("approve")}>
    <Check aria-hidden size={18} /><span className={ui.buttonLabel}>{t("adsConfirm")}</span>
  </button>;
  const headerAction = approveButton || ((canShare || approved) && <PageShare labelled title={t("adsWorkspace")}
    label={canShare ? t("adsShare") : t("share")} className={ui.compactAction}
    description={t(approved ? "shareInternal" : "shareInternalLink")}
    text={approved ? approvedAnnouncementShareText(day,rows,t,locale) : undefined}
    buildLink={origin=>new URL(announcementWorkspaceHref(day),origin).href} />);

  return <div className={`${ui.layout} ${css.workspace}`} lang={locale}
    data-help-mode={canApprove ? "approve" : canShare ? "share" : editor ? "edit" : undefined}>
    {back && <Link className={`${ui.textAction} ${ui.back}`} href={back.href} prefetch={false}>
      <ArrowLeft size={16} aria-hidden />{t(back.label)}
    </Link>}
    {preview && <p className={css.meta}>{t("adsDemo")}</p>}
    <header data-help-row className={ui.header}>
      <h1>{t("adsWorkspace")}<TitleHelp /></h1>
      <Link className={ui.textAction} href={templatesHref} prefetch={false}>
        <Files size={17} aria-hidden />{t("adsTemplates")}<ChevronRight size={15} aria-hidden />
      </Link>
    </header>
    <div className={css.week}>
      <nav className={css.date} aria-label={t("adsServiceDate")}>
        {arrow(-1)}
        <button type="button" className={`${ui.textAction} ${css.datePicker}`} aria-label={`${t("adsServiceDate")} · ${date}`}
          onClick={() => open("date")}><CalendarDays size={17} aria-hidden /><time dateTime={day}>{date}</time></button>
        {arrow(1)}
      </nav>
      {day !== currentDay && <Link className={ui.textAction} href={href(currentDay)} prefetch={false}>{t("wwCurrent")}</Link>}
    </div>
    <section className={css.summary} aria-labelledby="ads-status" data-approved={approved || undefined}>
      <div>
        <h2 id="ads-status">{approved ? <CircleCheck size={20} aria-hidden /> : <Clock3 size={19} aria-hidden />}{t(status)}</h2>
        {hint && <p>{t(hint)}</p>}
        {approved && week.approvedAt && <small>{t("adsApprovedTime")} · <time dateTime={week.approvedAt}>
          {new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short", hour12: true,timeZone:"America/Los_Angeles"}).format(new Date(week.approvedAt))} PT
        </time></small>}
      </div>
      {headerAction}
    </section>
    <a className={css.churchEvents} href="https://hyungjae.org/event/" target="_blank" rel="noopener noreferrer"
      aria-label={`${t("adsChurchEvents")} · ${t("linksOpen")}`}>
      <CalendarCheck size={19} aria-hidden />
      <span>{t("adsChurchEvents")}</span>
      <ArrowUpRight size={18} aria-hidden />
    </a>
    {newAds && <p role="status" className={ui.feedback}>{t("wwSheetChanged")}</p>}
    {!panel && error && <p role="alert" className={ui.error}>{t(error)}</p>}
    {slides && !preview && (week.revision > 0 || openStudio || newAds) && (
      <ApprovedSlides initiallyOpen={openStudio} teamArchive={teamArchive} key={week.day}
        day={day} revision={week.revision} rows={week.rows} confirmed={approved && !!week.approvedAt}
        refreshing={pending} refresh={() => {
          if (running.current || panel) return;
          running.current=true;
          start(async()=>{
            try {
              const latest=await readSlideSource(day);
              if (!latest || latest.revision < week.revision) {handleError("adsOperationFailed");return;}
              setError(undefined);
              setMessage(latest.revision===week.revision ? "wwRefreshed" : undefined);
              setWeek(latest);
              clearUpdate();
            } catch {handleError("adsOperationFailed");} finally { running.current=false; }
          });
        }} />
    )}
    {message && <p id="ads-result" role="status" className={ui.feedback}>{t(message)}</p>}

    <section className={css.items} aria-labelledby="ads-list-title">
      <div className={ui.sectionTitle}>
        <h2 id="ads-list-title">{t("adsSection")} <small>{count}</small></h2>
        {editor && <button type="button" className={headerAction ? ui.textAction : ui.compactAction}
          onClick={() => open("edit")} disabled={rows.length >= 50}>
          <Plus size={16} aria-hidden /><span className={ui.buttonLabel}>{t("adsAdd")}</span>
        </button>}
      </div>
      {editor && firstSundayHint}
      <div className={css.toolbar}>
        <span className={css.meta}>{t("adsSource")} · {t(source)}</span>
        {editor && <button type="button" className={ui.textAction} aria-haspopup="dialog"
          disabled={pending || (birthdayIndex<0 && rows.length>=50)} onClick={()=>openRoster("birthdays")}>
          <Cake size={17} aria-hidden />{t(birthdayIndex<0?"adsAddBirthdays":"adsRefreshBirthdays").replace("{month}",month)}
        </button>}
        {editor && !preview && <button type="button" className={ui.textAction}
          disabled={pending || (graduationIndex<0 && rows.length>=50)} onClick={()=>openRoster("graduates")}>
          {t("adsImportGraduates")}
        </button>}
        {(!preview || (canImport && rows.length > 0) || (editor && week.source === "sheet")) && <details className={css.tools}>
          <summary className={ui.textAction}>{t("adsSheetTools")}<ChevronDown size={16} aria-hidden /></summary>
          <div>
            {week.source && <p className={css.meta}>{t("adsNoSync")}</p>}
            {!preview && <a className={ui.textAction} href={announcementSourceUrl} target="_blank" rel="noreferrer">{t("adsShortSheet")}<ExternalLink size={14} aria-hidden /></a>}
            {canImport && rows.length > 0 && <button type="button" className={ui.textAction} onClick={() => open("import")}>{t("adsImport")}</button>}
            {editor && week.source === "sheet" && <button type="button" className={ui.textAction} onClick={() => open("copy")}>{t("adsUseApp")}</button>}
          </div>
        </details>}
      </div>
      {rows.length ? announcementPhases.map(phase => {
        const items = indexedRows.filter(({item}) => item.phase === phase);
        if (!items.length && !editor) return null;
        const title = t(phaseLabels[phase]);
        return <section key={phase} className={css.phase} aria-labelledby={`ads-phase-${phase}`}>
          <div className={css.phaseHeader}>
            <h3 id={`ads-phase-${phase}`}>{title} <small>{itemCount(items.length)}</small></h3>
            {editor && <button type="button" className={ui.iconAction} disabled={rows.length>=50}
              aria-label={t("uiAdsAddPhase")+" · "+title} title={t("uiAdsAddPhase")} onClick={()=>open("edit",rows.length,phase)}><Plus size={17} aria-hidden /></button>}
            {editor && items.length > 1 && <button type="button" className={ui.textAction} aria-haspopup="dialog"
              aria-label={`${t("adsReorder")} · ${title}`} onClick={() => open("order",items[0].sourceIndex)}>
              <ArrowDownUp size={16} aria-hidden />{t("adsReorder")}
            </button>}
          </div>
          <ol className={ui.list}>
            {items.map(({item,sourceIndex}, i) => <AnnouncementListEntry key={sourceIndex} row={item} number={i + 1} meta={item.category}>
              {editor && <button type="button" className={ui.iconAction} title={t("adsEdit")}
                aria-label={`${t("adsEdit")} · ${title} ${i + 1} · ${item.title}`} onClick={() => open("edit", sourceIndex)}>
                <PencilLine size={17} aria-hidden />
              </button>}
            </AnnouncementListEntry>)}
          </ol>
        </section>;
      }) : <div className={css.empty}>
        <p className={ui.empty}>{t("adsEmpty")}</p>
        {canImport && <button type="button" className={ui.textAction} onClick={() => open("import")}>{t("adsImport")}</button>}
      </div>}
      {canApprove && rows.length > 2 && <div className={css.footer}>{serviceSummary}{approveButton}</div>}
    </section>

    <dialog ref={dialog} className={ui.dialog} data-ordering={panel==="order" || undefined} data-editing={panel==="edit" || undefined} aria-labelledby="ads-dialog-title"
      onCancel={e=>{if (!canClose()) e.preventDefault();}} onClose={()=>setPanel(undefined)}>
      {panel && <>
        <header><h2 id="ads-dialog-title" tabIndex={-1}>{panel==="order" && t(phaseLabels[row.phase])+" · "}{t(label[panel])}</h2>
          <button type="button" className={ui.iconAction} aria-label={t("adsClose")} disabled={pending} onClick={closeEditor}><X size={21} aria-hidden/></button>
        </header>
        {panel==="order" ? <>
          <div className={css.editBody}>
            <p className={css.meta}>{t("adsOrderHint")}</p>
            {draftWarning}
            <AnnouncementOrder rows={rows} order={order} disabled={pending} onChange={setOrder} />
            {panelFeedback}
          </div>
          <div className={`${ui.dialogActions} ${css.editActions}`}>
            {cancel}
            <button type="button" className={ui.action} onClick={saveOrder}
              disabled={pending || order.every((id,i) => positions[i]===id)}>
              <span className={ui.buttonLabel}>{t("adsSaveOrder")}</span>
            </button>
          </div>
        </> : panel==="date" ? <form onSubmit={e=>{
          e.preventDefault();
          const selected=String(new FormData(e.currentTarget).get("date"));
          if (!isSunday(selected) || selected>maxDay) {handleError("adsPickSunday");return;}
          window.location.assign(href(selected));
        }}>
          <label>{t("adsPickSunday")}<input name="date" type="date" min="2000-01-02" step={7} max={maxDay} defaultValue={day} required/></label>
          <div className={ui.dialogActions}>
            <Link className={ui.textAction} href={href(currentDay)} onClick={()=>dialog.current?.close()} prefetch={false}>{t("wwCurrent")}</Link>
            <button type="submit" className={ui.compactAction}><span className={ui.buttonLabel}>{t("adsDateOpen")}</span></button>
          </div>
        </form> : <>
          {panel!=="edit" && serviceSummary}
          {panel==="approve" && canApprove && <>
            <p>{t("adsImpact")}</p>
            <div className={ui.dialogActions}>{cancel}<button className={ui.action} disabled={pending} onClick={()=>commit("approve")}><span className={ui.buttonLabel}>{t("adsApprove")}</span></button></div>
          </>}
          {panel==="import" && canImport && <>
            <p>{t(rows.length?"adsImportHint":"adsNoSync")}</p>
            {approved && <p className={ui.error}>{t("adsRecheck")}</p>}
            <div className={ui.dialogActions}>
              {cancel}<button className={ui.action} disabled={pending} onClick={()=>commit("import")}>
                <span className={ui.buttonLabel}>{t(rows.length?"adsImportConfirm":"adsImport")}</span>
              </button>
            </div>
          </>}
          {panel==="copy" && <>{draftWarning}<div className={ui.dialogActions}>{cancel}<button className={ui.action} disabled={pending} onClick={()=>commit("save")}><span className={ui.buttonLabel}>{t("adsAppCopy")}</span></button></div></>}
          {panel==="remove" && <>
            <strong>{rows[index]?.title}</strong><p>{t("adsRemoveHint")}</p>{draftWarning}
            <div className={ui.dialogActions}><button type="button" className={ui.textAction} disabled={pending} onClick={()=>setPanel("edit")}>{t("adsCancel")}</button>
              <button className={ui.action} disabled={pending} onClick={()=>commit("save",rows.filter((_,at)=>index!==at))}><span className={ui.buttonLabel}>{t("adsDeleteNow")}</span></button></div>
          </>}
          {panel==="edit" && <>
            <div ref={editBody} className={css.editBody}>
              {serviceSummary}
              {adding && <details className={css.templates} onToggle={e=>{if(e.currentTarget.open && templates===undefined)loadTemplates();}}>
                <summary className={ui.textAction}>{t("adsUseSaved")}<ChevronDown size={16} aria-hidden /></summary>
                <form onSubmit={e=>{e.preventDefault();loadTemplates();}}>
                  <input aria-label={t("adsSearch")} placeholder={t("adsSearch")} maxLength={120} value={query} onChange={e=>setQuery(e.target.value)}/>
                  <button className={ui.searchAction} disabled={pending} type="submit"><span className={ui.buttonLabel}>{t("adsSearchButton")}</span></button>
                </form>
                {archiveError && <p role="alert" className={ui.error}>{t("adsArchiveFailed")}</p>}
                {archive && archive.omitted > 0 && <p className={css.meta}>{t("adsArchiveSkipped").replace("{count}", String(archive.omitted))}</p>}
                {templates && choices.length===0 && <p>{t("adsNoTemplates")}</p>}
                <div className={css.pickerList}>
                  {templates && choices.map(choice=><button type="button" className={`${ui.textAction} ${css.templateChoice}`} key={choice.key} disabled={pending} onClick={e=>{
                    changeRow({...choice.row}); setImported(undefined); setSelectedArchive(choice.source==="archive" ? choice.original : undefined); setArchiveReviewed(false);
                    const picker=e.currentTarget.closest("details");
                    picker?.removeAttribute("open"); picker?.querySelector("summary")?.focus();
                  }}><span>{choice.row.title}</span><small>{[t(choice.source==="saved" ? "adsSavedTemplates" : "adsHistory"), choice.row.category,
                    choice.source==="archive" ? choice.original.dates.filter(Boolean).join(" – ") : ""].filter(Boolean).join(" · ")}</small></button>)}
                </div>
              </details>}
              <form id="ads-item-form" className={css.itemForm} onSubmit={e=>{e.preventDefault();if(changed)saveItem();}}>
                {selectedArchive && <div className={css.meta}>
                  <p>{t("adsArchiveHint")}</p>
                  {(selectedArchive.dates.some(Boolean) || selectedArchive.originalLink) && <p>{t("adsArchiveOriginal")} · {[...selectedArchive.dates, selectedArchive.originalLink].filter(Boolean).join(" · ")}</p>}
                </div>}
                {editor && (isBirthdayTitle(row.title,day) || (!row.title.trim() && birthdayIndex<0)) && <div>
                  <button type="button" className={ui.textAction} disabled={pending} onClick={()=>loadRoster("birthdays",row)}>
                    <Cake size={17} aria-hidden />{t("adsImportBirthdays").replace("{month}",month)}
                  </button>
                  {typeof imported==="number" && <p className={css.meta} role="status">
                    {t("adsBirthdaysReview").replace("{count}",String(imported))}
                  </p>}
                </div>}
                {!preview && editor && (!row.title.trim() || isGraduationTitle(row.title)) && <div>
                  <button type="button" className={ui.textAction} disabled={pending} onClick={()=>loadRoster("graduates",row)}>
                    {t("adsImportGraduates")} · {day.slice(0,7)}
                  </button>
                  {imported==="graduates" && <p className={css.meta} role="status">{t("adsGraduatesReview")}</p>}
                </div>}
                <AnnouncementFields row={row} disabled={pending} change={changeRow}/>
                {firstSundayItem && firstSundayHint}
                {selectedArchive && <label className={css.archiveReviewed}>
                  <input type="checkbox" checked={archiveReviewed} disabled={pending} onChange={e=>setArchiveReviewed(e.target.checked)}/>{t("adsArchiveReview")}
                </label>}
                <label>{t("adsPosition")}<select disabled={pending} value={position} onChange={e=>setSelectedPosition(Number(e.target.value))}>
                  {positions.map((slot,i)=><option key={slot} value={slot}>{i+1}</option>)}
                </select></label>
                <fieldset className={css.audio} disabled={pending}>
                  <legend>{t("adsAudio")}</legend>
                  {announcementAudio.map(({key, team, label}) => <label key={key}>
                    <input type="checkbox" checked={!!row[key]} onChange={e => {
                      const next = { ...row };
                      if (e.target.checked) next[key] = true;
                      else delete next[key];
                      changeRow(next);
                    }} />
                    <span>{t(label)}</span><small>{t(team)}</small>
                  </label>)}
                  <small>{t("adsAudioHint")}</small>
                </fieldset>
                {draftWarning}
              </form>
              {panelFeedback}
            </div>
            <div className={`${ui.dialogActions} ${css.editActions}`}>
              {!adding && <button type="button" className={`${ui.textAction} ${ui.error} ${css.remove}`} disabled={pending} onClick={()=>{setError(undefined);setPanel("remove");dialog.current?.scrollTo(0,0);}}>{t("adsRemove")}</button>}
              {cancel}<button type="submit" form="ads-item-form" disabled={pending || !changed || Boolean(selectedArchive && !archiveReviewed)} className={ui.action}><span className={ui.buttonLabel}>{t("adsDraft")}</span></button>
            </div>
          </>}
        </>}
        {panel!=="edit" && panel!=="order" && panelFeedback}
      </>}
    </dialog>
  </div>;
}
