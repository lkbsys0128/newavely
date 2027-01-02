"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles, ChevronDown } from "lucide-react";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canPrepareScript, scriptSource, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hasSermon, hostFields, type Host } from "@/lib/worship-mc";
import { finalQualityIssues, type Fallback } from "@/lib/worship-script-ai";
import { hostDraft } from "./actions";
import { preparePendingScript } from "./prepare-script";
import { ScriptReview } from "./script-review";
import { ScriptText, ReviewFlags } from "./script-reader";
import css from "./worship.module.css";

export type ScriptSample = { text:string; host:Host; issues:Fallback[]; styleWeeks?:number };
type Proposal = ScriptSample & {week:Week};

export function ScriptWriter({week,previous,preview,sample,busy,setBusy,stale,dirty,onOverwrite,apply}:{
  week:Week; previous:string; preview?:Notice[]; sample?:ScriptSample; busy:boolean; setBusy:(value:boolean)=>void;
  dirty?:boolean; onOverwrite:(next:Week,issues:Fallback[])=>void;
  stale?:boolean; apply:(next:Week,value:string,host:Host)=>void;
}) {
  const {t,locale}=useLanguage();
  const [direct,setDirect]=useState(false);
  const confirmed=adsConfirmed(week);
  const overwrite=confirmed && direct && !!previous;
  const [message,setMessage]=useState<MessageKey>();
  const [connectionIssue,setConnectionIssue]=useState<"offline" | "unknown">();
  const [styleWeeks,setStyleWeeks]=useState(0);
  const [proposal,setProposal]=useState<Proposal>();
  const modal=useRef<HTMLDialogElement>(null);
  const running=useRef(false);
  useEffect(()=>{
    if (proposal) {
      modal.current?.showModal();
      modal.current?.querySelector<HTMLElement>("h2")?.focus({preventScroll:true});
    }
  },[proposal]);
  if (!canPrepareScript(week) || !week.canImport) return null;

  async function write() {
    const digest=week.materials?.digest;
    const source=scriptSource(week);
    if (!source || (confirmed && !digest) || running.current || busy) return;
    setMessage(undefined);
    setConnectionIssue(undefined);
    if (preview) {
      const host={...hostFields(week.day,week.sermonInfo),source,greeting:hasSermon(week.sermonInfo)?"우리의 작은 친절로 이웃을 비춰요!":""};
      const base=draftFromAnnouncements(preview,host,"all","",confirmed,!!week.materials?.managedAds);
      const generated=confirmed && sample ? sample : {...base,issues:finalQualityIssues(base.text)};
      if (!overwrite) {setProposal({...generated,week});return;}
      const old=week.tasks.script;
      const script:Task={assignee:old?.assignee ?? "",note:old?.note ?? "",state:"review",basis:source,
        script:generated.text,host:generated.host,revision:(old?.revision ?? 0)+1,who:t("wwDemo"),
        at:new Date().toISOString(),published:old?.published};
      const history=week.versions?.length ? week.versions : old ? [old] : [];
      onOverwrite({...week,tasks:{...week.tasks,script},versions:[script,...history]},generated.issues);
      return;
    }
    if (navigator.onLine === false) {setConnectionIssue("offline");return;}
    running.current=true;
    setBusy(true);
    setMessage("mcWriting");
    try {
      const revision=week.tasks.script?.revision ?? 0;
      const result=confirmed ? await hostDraft(week.day,digest!,{...hostFields(week.day),source},"all","",
        {kind:"script",revision,overwrite}) : await preparePendingScript(week.day,source,"",true,revision);
      if ("error" in result && result.error) {
        setMessage(result.error==="wwCheckAds" && previous ? "mcWaitReapproval" : result.error);
        return;
      }
      const generated=result as Partial<Proposal> & {overwritten?:boolean};
      if (!generated.week || !generated.host || !generated.text || !Array.isArray(generated.issues)) {
        setMessage("mcAiFailed");return;
      }
      setStyleWeeks(generated.styleWeeks ?? 0);
      if (generated.overwritten) {
        setMessage(undefined);
        onOverwrite(generated.week,generated.issues);
        return;
      }
      if (!generated.issues.length && !stale && generated.text===previous && generated.host.source===source) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      if (!confirmed || previous || generated.issues.length || generated.styleWeeks) setProposal({week:generated.week,text:generated.text,host:generated.host,issues:generated.issues,styleWeeks:generated.styleWeeks});
      else apply(generated.week,generated.text,generated.host);
    } catch {setMessage("mcAiFailed");setConnectionIssue("unknown");}
    finally {running.current=false;setBusy(false);}
  }

  const styleNote=(count:number)=>t(preview?"mcStyleExample":"mcStyleUsed").replace("{n}",String(count));
  return <div className={css.writer}>
    <div className={css.writerHeading}>
      <div className={css.writerIcon}><Sparkles size={21} aria-hidden/></div>
      <div><strong>{t("mcAiWorkspace")}</strong>
        <p>{t(stale?"mcNewBasis":confirmed?"mcWriteHint":"mcDraftAiHint")}</p>
        {!preview && <p>{styleWeeks ? styleNote(styleWeeks) : t("mcStyleHint")}</p>}
      </div>
    </div>
    <button type="button" className={css.generate} disabled={busy} onClick={write}>
      <Sparkles size={17} aria-hidden/>{t(message==="mcWriting"?"mcWriting":overwrite?"mcOverwriteAction":previous?"mcRewrite":"mcWrite")}
    </button>
    {!hasSermon(week.sermonInfo) && <small>{t("mcSermonOptional")}</small>}
    {previous && !overwrite && <small>{t("mcCompareHint")}</small>}
    {confirmed && previous && <details className={css.writerOptions}>
      <summary>{t("mcRegenerateOptions")}<ChevronDown size={15} aria-hidden/></summary>
      <label className={css.check}>
        <input type="checkbox" checked={overwrite} disabled={busy} onChange={e=>setDirect(e.target.checked)}/>
        {t("mcOverwrite")}
      </label>
      {overwrite && <small>{t("mcOverwriteHint")} {dirty && t("mcOverwriteDirty")}</small>}
    </details>}
    {preview && <small>{t("mcRegeneratePreview")}</small>}
    <AiSkillGuide kind="host"/>
    {message === "mcWriting" && <p role="status" className={css.feedback}>{t(message)}</p>}
    {(connectionIssue || (message && message!=="mcWriting")) && <p role="alert" className={css.feedback}>
      {message && t(message)}{connectionIssue && " "}{connectionIssue === "offline"
        ? (locale === "ko" ? "연결이 끊겼습니다. 기존 대본은 유지됩니다. 연결 후 다시 시도해 주세요." : "You are offline. Your existing script stays here. Reconnect and try again.")
        : connectionIssue === "unknown" ? (locale === "ko" ? "편집 내용은 유지됩니다. 결과가 불확실하면 저장된 대본을 먼저 확인해 주세요." : "Your edits stay here. Check the saved script if the result is uncertain.") : null}
    </p>}
    {proposal && <dialog ref={modal} aria-label={t("mcNewScript")}
      className={css.rewriteDialog+" "+css.scriptProposalDialog}
      onClose={()=>setProposal(undefined)}>
      {(() => {
        const comparison=!!previous && previous!==proposal.text;
        const header=<>
          <h2 tabIndex={-1}>{t("mcNewScript")}</h2>
          <p>{t("mcReviewAi")}</p>
          {!!proposal.styleWeeks && <small className={css.styleNote}>{styleNote(proposal.styleWeeks)}</small>}
          {!confirmed && week.materials?.managedAds && <p role="status" className={css.draftRosterStatus}>{t("mcDraftRosterReview")}</p>}
          {!proposal.issues.length && <p role="status" className={css.qualityPassed}>{t("mcQualityPassed")}</p>}
          {comparison && <ReviewFlags text={proposal.text} issues={proposal.issues}/>}
        </>;
        return comparison ? <ScriptReview current={previous} proposed={proposal.text}
        dialogHeader={header} canRetain={false} cancel={()=>modal.current?.close()} apply={value=>{
          modal.current?.close();
          setProposal(undefined);
          apply(proposal.week,value,proposal.host);
        }}/> : <>
        <div className={css.proposalScroll}>
          {header}
          <ScriptText text={proposal.text} issues={proposal.issues} allowCopy={confirmed}/>
        </div>
        <div className={css.proposalActions}>
          <button type="button" className={css.hostAction} onClick={()=>modal.current?.close()}>{t(previous?"wwKeepScript":"wwCancel")}</button>
          <button type="button" className={css.save} onClick={()=>{
            modal.current?.close();
            setProposal(undefined);
            apply(proposal.week,proposal.text,proposal.host);
          }}>{t("mcUseAi")}</button>
        </div>
      </>;
      })()}
    </dialog>}
  </div>;
}
