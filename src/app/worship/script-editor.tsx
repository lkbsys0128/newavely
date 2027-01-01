"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FilePenLine, Save, Send, ClipboardCheck } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import type { Revision, Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, canPrepareScript, scriptSource, type Notice } from "@/lib/worship-materials";
import { hostFields, hostSchema, divider, isItem, publicationIssue, splitScript, type Host, type ScriptPosition } from "@/lib/worship-mc";
import type { Fallback } from "@/lib/worship-script-ai";
import { greetingTarget } from "@/lib/worship-greeting";
import { GreetingWriter } from "./greeting-writer";
import { ScriptWriter, type ScriptSample } from "./script-writer";
import { CopyScript, ScriptText, ScriptPhasePicker, type ScriptPhase } from "./script-reader";
import { scriptHistory } from "./actions";
import { WeeklyScript } from "./weekly-script";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

export { ScriptReader } from "./script-reader";

type Props={
  week:Week; current:boolean; preview?:Notice[]; sample?:ScriptSample; draft:Update; clean:boolean;
  error?:MessageKey; position?:ScriptPosition; save:()=>void; sync:()=>void; reload:()=>void;
  onOverwrite:(next:Week,issues:Fallback[])=>void; refreshBasis:(week:Week)=>void;
  busy:boolean; setBusy:(busy:boolean)=>void; setGreetingEditingBusy?:(busy:boolean)=>void; setDraft:(draft:Update)=>void; publish:(mode:"standard"|"manualReview")=>void;
  closePublished:()=>void;
};

export function ScriptEditor({week,current,preview,sample,draft,clean,busy,onOverwrite,refreshBasis,
  setBusy,setGreetingEditingBusy,setDraft,publish,save,sync,reload,error,position,closePublished}:Props) {
  const {t,locale}=useLanguage();
  const {day,materials,sermonInfo}=week;
  const host=hostSchema.safeParse(draft.host).data ?? hostFields(day,sermonInfo);
  const text=draft.script ?? "";
  const source=scriptSource(week);
  const editable=current && (week.editor || !!week.editableSteps?.includes("script")) && !!source && !materials?.sheetPending;
  const confirmed=adsConfirmed(week);
  const approved=editable && confirmed && canDraftFromSheet(week);
  const stale=!!text && host.source!==source;
  const rows=preview && materials?.digest==="revised" ? [...preview.slice(0,1),
    {phase:"start" as const,title:"주차 안내",body:"오늘은 북쪽 주차장을 이용해주세요."},...preview.slice(1)] : preview;
  const published=!!week.tasks.script?.published && week.tasks.script.state==="done" && !stale && editable && confirmed;
  const [editing,setEditing]=useState(published && clean);
  const [editPhase,setEditPhase]=useState<ScriptPhase>("start");
  const separator="\n\n"+divider+"\n\n";
  const boundary=text.indexOf(separator);
  const openingText=boundary<0?text:text.slice(0,boundary);
  const closingText=boundary<0?"":text.slice(boundary+separator.length);
  function editSection(value:string) {
    const start=editPhase==="start"?value:openingText;
    const end=editPhase==="end"?value:closingText;
    edit(start+(end || boundary>=0?separator+end:""),{...host,manual:true});
  }
  const [before,setBefore]=useState(draft);
  const [versions,setVersions]=useState<Revision[]>();
  const [historyError,setHistoryError]=useState(false);
  const [proposal,setProposal]=useState<{text:string;host:Host;canRetain:boolean}>();
  const top=useRef<HTMLDivElement>(null);
  const feedbackRef=useRef<HTMLParagraphElement>(null);
  const target=useRef<HTMLTextAreaElement>(null);
  const empty=!text.trim() || text.trim()==="할렐루야!";
  // Legacy drafts may have been edited before the manual flag existed. Offer
  // explicit review, never an automatic retry or a change to the source roster.
  const initialIssue=approved && text && !stale && !empty ? publicationIssue(host,text) : undefined;
  const rosterMismatch=error==="mcNames" || initialIssue==="mcNames";
  const skippedItem=/(?:^|\n\n)\d+\. [^\n]+\n[ \t]*(?:스킵|생략|\[스킵\]|\[생략\])[ \t]*(?:\n\n|$)/.test(text);
  const manualReview=clean && approved && !stale && !host.manual && draft.state==="review" &&
    (editing || rosterMismatch || skippedItem);
  const issue=manualReview && !empty ? publicationIssue({...host,manual:true},text) : initialIssue;
  const ready=draft.state==="review" && !issue && !stale && !empty && approved;
  const publishButton=(ready || (editing && approved)) && <button type="button" className={css.save} disabled={busy || !ready} onClick={()=>{
    if (window.confirm(t(manualReview?"mcReviewRelease":host.manual?"mcManualRelease":"mcRelease"))) {
      publish(manualReview?"manualReview":"standard");
    }
  }}><Send size={16} aria-hidden/>{t(manualReview?(editing?"mcReviewPublish":"mcPublishAsIs"):clean && draft.state==="review"?"mcPublish":"mcSaveAndPublish")}</button>;
  const problem=position && splitScript(text)[position.phase].filter(isItem)[position.number-1]?.split("\n")[0];
  useEffect(()=>{
    if (error) feedbackRef.current?.scrollIntoView({block:"nearest"});
  },[error]);

  function edit(script:string,fields=host) {
    setDraft({...draft,script,host:fields,state:"review"});
    setProposal(undefined);
  }
  function begin() {
    setBefore(draft);
    if (stale || !text) {
      edit(text || "할렐루야! ",{...hostFields(day,sermonInfo),source:source ?? "",manual:true});
    }
    setEditing(true);
    requestAnimationFrame(()=>{
      const element=target.current ?? top.current;
      element?.focus({preventScroll:true});
      element?.scrollIntoView({block:"start"});
    });
  }
  function cancel() {
    if (published && before.state==="done" && before.host?.source===week.basis?.script) {
      closePublished();
      return;
    }
    if ((!empty || before.script) && JSON.stringify(before)!==JSON.stringify(draft) && !window.confirm(t("wwDiscard"))) return;
    setDraft(before);
    setEditing(false);
  }
  async function history(more=false) {
    setBusy(true);
    setHistoryError(false);
    try {
      const page=preview ? week.versions ?? [] : await scriptHistory(day,more?versions?.at(-1)?.revision:undefined);
      if (!page) throw new Error();
      setVersions(more?[...(versions ?? []),...page]:page);
    } catch {setHistoryError(true);}
    finally {setBusy(false);}
  }

  const writer=editable && week.canImport && canPrepareScript(week) && <ScriptWriter dirty={!clean} onOverwrite={onOverwrite} sample={sample}
    week={week} preview={rows} busy={busy} setBusy={setBusy} previous={text} stale={stale}
    apply={(next,value,fields)=>{refreshBasis(next);edit(value,fields);setEditing(false);}}/>;
  const greetingWriter=editable && week.canImport && canPrepareScript(week) && (editing || greetingTarget(text)) &&
    <GreetingWriter week={week} text={text} host={host} preview={!!preview} busy={busy}
      setBusy={value=>{setGreetingEditingBusy?.(value && editing);setBusy(value);}}
      apply={value=>{refreshBasis(value.week);edit(value.text,value.host);}}/>;
  const refreshNeeded=error && ["wwChanged","wwCheckAds","wwSheetChanged","wwConflict"].includes(error);
  const message=manualReview && rosterMismatch && !issue && (!error || error==="mcNames")
    ? editing?"mcReviewNames":"mcEditNames" : error || issue;
  const feedback=message && <p ref={feedbackRef} className={css.feedback} role="alert">
    {problem && <strong>{problem} · </strong>}{t(message)}
    {refreshNeeded && editable && <button type="button" className={css.hostAction} disabled={busy} onClick={reload}>{t("wwReload")}</button>}
  </p>;
  if (proposal) return <ScriptReview current={text} proposed={proposal.text}
    cancel={()=>setProposal(undefined)} canRetain={proposal.canRetain}
    apply={value=>edit(value,host.manual && value!==proposal.text ? {...proposal.host,manual:true} : proposal.host)}/>;

  if (!editable || (!editing && (!text || (stale && clean)))) return <>
    {stale && !approved && canDraftFromSheet(week) && <p role="status">{t("mcWaitReapproval")}</p>}
    {greetingWriter}
    {week.editor && <WeeklyScript ai={writer} week={week} draft={draft} current={current} preview={rows}
      reload={canDraftFromSheet(week) || materials?.managedAds?reload:sync}
      edit={reading=>edit(reading.text,reading.host)} compare={setProposal}/>}
    {feedback}
    {editable && <button type="button" className={css.hostAction} disabled={busy} onClick={begin}>
      {t(text?"mcEditAgain":"mcManualStart")}
    </button>}
    {text && <details className={css.materialTools}>
      <summary>{t("mcPrevious")}</summary><ScriptText text={text}/>
    </details>}
  </>;

  if (editing) return <div className={css.hostEditor} ref={top} tabIndex={-1}>
    <div className={css.hostToolbar}>
      <span>{t("mcEdit")}</span>
      <button type="button" className={css.hostAction} disabled={busy} onClick={cancel}>{t("mcCancelEdit")}</button>
      <button type="button" className={approved?css.hostAction:css.save} disabled={busy || clean || empty || text.length>30000}
        onClick={save}>{t("mcSave")}</button>
      {publishButton}
    </div>
    {feedback}
    {greetingWriter}
    {stale && !clean && <p role="status" className={css.feedback}>{t("mcGreetingAdsReview")}</p>}
    {!week.canImport && <p>{t("mcDraftOnly")}</p>}
    <ScriptPhasePicker phase={editPhase} choose={setEditPhase}/>
    <label className={css.scriptBody}>
      <span id="script-edit-hint">{t("mcEditHint")}</span>
      <textarea lang="ko" ref={target} rows={18} maxLength={Math.max(0,30000-(editPhase==="start"?closingText.length:openingText.length)-(editPhase==="end" || boundary>=0?separator.length:0))} value={editPhase==="start"?openingText:closingText}
        aria-label={t("mcRaw")} aria-describedby="script-edit-hint"
        onChange={event=>editSection(event.target.value)}/>
    </label>
    <details className={css.materialTools}>
      <summary>{t("mcHandoff")}</summary>
      <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee}
        onChange={e=>setDraft({...draft,assignee:e.target.value,state:"review"})}/></label>
      <label>{t("wwNote")}<textarea rows={2} maxLength={500} value={draft.note}
        onChange={e=>setDraft({...draft,note:e.target.value,state:"review"})}/></label>
    </details>
  </div>;

  const draftHint = !confirmed ? "mcDraftAiStatus" : approved ? "mcReadyToReview"
    : clean && draft.state==="review" && !stale && !week.canImport ? "mcAwaitingPublication" : "mcDraftOnly";
  return <div className={css.hostEditor} ref={top} tabIndex={-1}>
    <div className={css.scriptDocumentToolbar}>
      <div className={css.scriptDocumentStatus}>
        <ClipboardCheck size={19} aria-hidden/><div><strong>{t(clean?"mcSavedDraft":"mcUnsaved")}</strong>
          <small>{t(draftHint)}</small></div>
      </div>
      <div className={css.scriptDocumentActions}>
      {approved && <CopyScript text={text}/>}
      <button type="button" className={css.hostAction} disabled={busy} onClick={begin}><FilePenLine size={16} aria-hidden/>{t("mcEdit")}</button>
      {!clean && <button type="button" className={ready?css.hostAction:css.save} disabled={busy} onClick={save}><Save size={16} aria-hidden/>{t("mcSave")}</button>}
      {publishButton}
      </div>
    </div>
    {feedback}
    {greetingWriter}
    {stale && !clean && <p role="status" className={css.feedback}>{t("mcGreetingAdsReview")}</p>}
    {!confirmed && !week.canImport && <p>{t("mcDraftOnly")}</p>}
    {!approved && clean && canPrepareScript(week) && <WeeklyScript ai={writer} week={week} draft={draft} current={current} preview={rows}
      reload={reload} edit={reading=>edit(reading.text,reading.host)} compare={setProposal}/>}
    {(approved || (!approved && !clean && writer)) && <details className={css.regenerate}>
      <summary>{t("mcRegenerate")}</summary>
      {writer}
    </details>}
    <ScriptText text={text} allowCopy={approved}/>
    {week.editor && week.tasks.script?.script && <details className={css.materialTools}
      onToggle={e=>{if (e.currentTarget.open && !versions) void history();}}>
      <summary>{t("mcHistory")}</summary>
      {historyError && <p role="alert">{t("wwError")}</p>}
      {versions?.map(v=><details key={v.revision}>
        <summary>v{v.revision} · {v.who} · {new Date(v.at).toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "America/Los_Angeles", hour12: true })} PT {v.state==="done" && t("wwPublished")}</summary>
        <p lang="ko">{v.script}</p>
        <button type="button" className={css.hostAction} disabled={busy} onClick={()=>{
          if (window.confirm(t("mcRestoreAsk"))) edit(v.script ?? "",v.host ?? hostFields(day,sermonInfo));
        }}>{t("mcRestore")}</button>
      </details>)}
      {!preview && (versions?.at(-1)?.revision ?? 0)>1 &&
        <button type="button" className={css.hostAction} onClick={()=>history(true)}>{t("mcMore")}</button>}
    </details>}
  </div>;
}
