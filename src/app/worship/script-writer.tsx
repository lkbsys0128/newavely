"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles, ChevronDown } from "lucide-react";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canPrepareScript, scriptSource, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hasSermon, hostFields, splitScript, type Host } from "@/lib/worship-mc";
import { finalQualityIssues, type Fallback } from "@/lib/worship-script-ai";
import { hostDraft } from "./actions";
import { preparePendingScript } from "./prepare-script";
import { ScriptReview } from "./script-review";
import { ScriptText } from "./script-reader";
import css from "./worship.module.css";

export type ScriptSample = { text:string; host:Host; issues:Fallback[] };
type Proposal = ScriptSample & {week:Week};

export function ScriptWriter({week,previous,preview,sample,busy,setBusy,stale,dirty,onOverwrite,apply}:{
  week:Week; previous:string; preview?:Notice[]; sample?:ScriptSample; busy:boolean; setBusy:(value:boolean)=>void;
  dirty?:boolean; onOverwrite:(next:Week,issues:Fallback[])=>void;
  stale?:boolean; apply:(next:Week,value:string,host:Host)=>void;
}) {
  const {t}=useLanguage();
  const [direct,setDirect]=useState(false);
  const confirmed=adsConfirmed(week);
  const overwrite=confirmed && direct && !!previous;
  const [message,setMessage]=useState<MessageKey>();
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
      if (generated.overwritten) {
        setMessage(undefined);
        onOverwrite(generated.week,generated.issues);
        return;
      }
      if (!generated.issues.length && !stale && generated.text===previous && generated.host.source===source) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      if (!confirmed || previous || generated.issues.length) setProposal({week:generated.week,text:generated.text,host:generated.host,issues:generated.issues});
      else apply(generated.week,generated.text,generated.host);
    } catch {setMessage("mcAiFailed");}
    finally {running.current=false;setBusy(false);}
  }

  return <div className={css.writer}>
    <div className={css.writerHeading}>
      <div className={css.writerIcon}><Sparkles size={21} aria-hidden/></div>
      <div><strong>{t("mcAiWorkspace")}</strong>
        <p>{t(stale?"mcNewBasis":confirmed?"mcWriteHint":"mcDraftAiHint")}</p>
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
    {message && message!=="mcWriting" && <p role="alert" className={css.feedback}>{t(message)}</p>}
    {proposal && <dialog ref={modal} aria-label={t("mcNewScript")}
      className={css.rewriteDialog+" "+css.scriptProposalDialog}
      onClose={()=>setProposal(undefined)}>
      {(() => {
        const comparison=!!previous && previous!==proposal.text;
        const header=<>
          <h2 tabIndex={-1}>{t("mcNewScript")}</h2>
          <p>{t("mcReviewAi")}</p>
          {!confirmed && week.materials?.managedAds && <p role="status" className={css.draftRosterStatus}>{t("mcDraftRosterReview")}</p>}
          {!proposal.issues.length && <p role="status" className={css.qualityPassed}>{t("mcQualityPassed")}</p>}
      {proposal.issues.length>0 && <aside className={css.fallbackSummary}>
        <strong>{t("mcFallback")}</strong>
        {proposal.issues.map(({index,reason})=>previous && previous!==proposal.text ?
          <small key={index}>{index===1?t("mcGreetingText"):proposal.text.split("\n\n")[index]?.split("\n")[0]} · {t(reason)}</small> :
          <button type="button" key={index} className={css.hostAction}
            onClick={()=>{
              const phase=index>splitScript(proposal.text).start.length?"end":"start";
              modal.current?.querySelector<HTMLButtonElement>(`[data-script-phase="${phase}"]`)?.click();
              requestAnimationFrame(()=>modal.current?.querySelector<HTMLElement>(`[data-fallback="${index}"]`)?.focus());
            }}>
            {index===1?t("mcGreetingText"):proposal.text.split("\n\n")[index]?.split("\n")[0]}
          </button>)}
      </aside>}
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
