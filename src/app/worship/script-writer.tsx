"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields, type Host } from "@/lib/worship-mc";
import type { Fallback } from "@/lib/worship-script-ai";
import { hostDraft } from "./actions";
import { ScriptText } from "./script-reader";
import css from "./worship.module.css";

export type ScriptSample = { text:string; host:Host; issues:Fallback[] };
type Proposal = ScriptSample & {week:Week};

export function ScriptWriter({week,previous,preview,sample,busy,setBusy,stale,apply}:{
  week:Week; previous:string; preview?:Notice[]; sample?:ScriptSample; busy:boolean; setBusy:(value:boolean)=>void;
  stale?:boolean; apply:(next:Week,value:string,host:Host)=>void;
}) {
  const {t}=useLanguage();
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
      if (sample) {setProposal({...sample,week});return;}
      if (!previous) {setMessage("mcAiPreview");return;}
      const host={...hostFields(week.day,week.sermonInfo),source,greeting:"우리의 작은 친절로 이웃을 비춰요!"};
      setProposal({...draftFromAnnouncements(preview,host,"all","",true),week,issues:[]});
      return;
    }
    running.current=true;
    setBusy(true);
    setMessage("mcWriting");
    try {
      const result=await hostDraft(week.day,digest,{...hostFields(week.day),source},"all","",
        {kind:"script",revision:week.tasks.script?.revision ?? 0});
      if ("error" in result && result.error) {
        setMessage(result.error==="wwCheckAds" && previous ? "mcWaitReapproval" : result.error);
        return;
      }
      if (!("week" in result) || !result.week || !result.host || !result.text) {setMessage("mcAiFailed");return;}
      if (!result.issues.length && !stale && result.text===previous && result.host.source===source) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      if (previous || result.issues.length) setProposal({week:result.week,text:result.text,host:result.host,issues:result.issues});
      else apply(result.week,result.text,result.host);
    } catch {setMessage("mcAiFailed");}
    finally {running.current=false;setBusy(false);}
  }

  return <div className={css.writer}>
    {stale && <strong>{t("mcNewBasis")}</strong>}
    <button type="button" className={css.generate} disabled={busy} onClick={write}>
      <Sparkles size={16} aria-hidden/>{t(message==="mcWriting"?"mcWriting":previous?"mcRewrite":"mcWrite")}
    </button>
    {previous && !stale && <small>{t("mcRegenerateHint")}</small>}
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
