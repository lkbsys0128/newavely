"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields, type Host } from "@/lib/worship-mc";
import type { Fallback } from "@/lib/worship-script-ai";
import { hostDraft } from "./actions";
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
  const overwrite=direct && !!previous;
  const [message,setMessage]=useState<MessageKey>();
  const [proposal,setProposal]=useState<Proposal>();
  const modal=useRef<HTMLDialogElement>(null);
  const running=useRef(false);
  useEffect(()=>{if (proposal) modal.current?.showModal();},[proposal]);
  if (!canDraftFromSheet(week) || !adsConfirmed(week)) return null;

  async function write() {
    const digest=week.materials?.digest;
    const source=week.basis?.script;
    if (!source || !digest || running.current || busy) return;
    setMessage(undefined);
    if (preview) {
      if (!previous && !sample) {setMessage("mcAiPreview");return;}
      const host={...hostFields(week.day,week.sermonInfo),source,greeting:"우리의 작은 친절로 이웃을 비춰요!"};
      const generated=sample ?? {...draftFromAnnouncements(preview,host,"all","",true),issues:[]};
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
      const result=await hostDraft(week.day,digest,{...hostFields(week.day),source},"all","",
        {kind:"script",revision:week.tasks.script?.revision ?? 0,overwrite});
      if ("error" in result && result.error) {
        setMessage(result.error==="wwCheckAds" && previous ? "mcWaitReapproval" : result.error);
        return;
      }
      if (!("week" in result) || !result.week || !result.host || !result.text) {setMessage("mcAiFailed");return;}
      if ("overwritten" in result && result.overwritten) {
        setMessage(undefined);
        onOverwrite(result.week,result.issues);
        return;
      }
      if (!result.issues.length && !stale && result.text===previous && result.host.source===source) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      if (previous || result.issues.length) setProposal({week:result.week,text:result.text,host:result.host,issues:result.issues});
      else apply(result.week,result.text,result.host);
    } catch {setMessage("mcAiFailed");}
    finally {running.current=false;setBusy(false);}
  }

  return <div className={css.writer}>
    {stale && <strong>{t("mcNewBasis")}</strong>}
    {previous && <label className={css.check}>
      <input type="checkbox" checked={overwrite} disabled={busy} onChange={e=>setDirect(e.target.checked)}/>
      {t("mcOverwrite")}
    </label>}
    {overwrite && <small>{t("mcOverwriteHint")} {dirty && t("mcOverwriteDirty")}</small>}
    <button type="button" className={css.generate} disabled={busy} onClick={write}>
      <Sparkles size={16} aria-hidden/>{t(message==="mcWriting"?"mcWriting":overwrite?"mcOverwriteAction":previous?"mcRewrite":"mcWrite")}
    </button>
    {previous && !stale && !overwrite && <small>{t("mcRegenerateHint")}</small>}
    <small>{t(preview ? previous || sample ? "mcRegeneratePreview" : "mcAiPreview" : "mcWriteHint")}</small>
    {message && message!=="mcWriting" && <p role="alert" className={css.feedback}>{t(message)}</p>}
    {proposal && <dialog ref={modal} aria-label={t("mcNewScript")} className={css.rewriteDialog}
      onClose={()=>setProposal(undefined)}>
      <h2>{t("mcNewScript")}</h2>
      <p>{t("mcReviewAi")}</p>
      {proposal.issues.length>0 && <aside className={css.fallbackSummary}>
        <strong>{t("mcFallback")}</strong>
        {proposal.issues.map(({index})=><button type="button" key={index} className={css.hostAction}
          onClick={()=>modal.current?.querySelector<HTMLElement>(`[data-fallback="${index}"]`)?.focus()}>
          {index===1?t("mcGreetingText"):proposal.text.split("\n\n")[index].split("\n")[0]}
        </button>)}
      </aside>}
      {previous && <details><summary>{t("mcPrevious")}</summary><ScriptText text={previous}/></details>}
      <ScriptText text={proposal.text} issues={proposal.issues}/>
      <div className={css.readTools}>
        <button type="button" className={css.hostAction} onClick={()=>modal.current?.close()}>{t(previous?"wwKeepScript":"wwCancel")}</button>
        <button type="button" className={css.save} onClick={()=>{
          modal.current?.close();
          setProposal(undefined);
          apply(proposal.week,proposal.text,proposal.host);
        }}>{t("mcUseAi")}</button>
      </div>
    </dialog>}
  </div>;
}
