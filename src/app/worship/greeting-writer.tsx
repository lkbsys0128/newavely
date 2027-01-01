"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { applyScriptGreeting, greetingTarget, rebaseScriptGreeting, sameGreetingAds } from "@/lib/worship-greeting";
import { hasSermon, type Host } from "@/lib/worship-mc";
import { worshipSermonHref } from "@/lib/worship-workspaces";
import type { Week } from "@/lib/weekly-worship";
import { regenerateScriptGreeting } from "./script-greeting";
import css from "./worship.module.css";

type Proposal=NonNullable<ReturnType<typeof applyScriptGreeting>>;

export function GreetingWriter({week,text,host,preview,busy,setBusy,apply}:{
  week:Week;text:string;host:Host;preview:boolean;busy:boolean;setBusy:(busy:boolean)=>void;
  apply:(proposal:Proposal)=>void;
}) {
  const {t,locale}=useLanguage();
  const [message,setMessage]=useState<MessageKey>();
  const [writing,setWriting]=useState(false);
  const [proposal,setProposal]=useState<{value:Proposal;request:{week:Week;host:Host}}>();
  const rebased=proposal && rebaseScriptGreeting(proposal.value,proposal.request,{week,host,text});
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const modal=useRef<HTMLDialogElement>(null);
  const running=useRef(false);
  useEffect(()=>{if (proposal) modal.current?.showModal();},[proposal]);

  async function generate() {
    if (busy || running.current || !hasSermon(week.sermonInfo) || !greetingTarget(text)) return;
    setMessage(undefined);
    running.current=true;setWriting(true);setBusy(true);
    try {
      if (preview) {
        // Exercise the real waiting/editing path with synthetic data only in development.
        if (process.env.NODE_ENV==="development" && new URLSearchParams(window.location.search).get("greeting")==="1")
          await new Promise(resolve=>window.setTimeout(resolve,5000));
        if (!mounted.current) return;
        const value=applyScriptGreeting(week,text,host,"우리의 작은 섬김으로 이웃을 비춰요!",sameGreetingAds(week,host));
        if (value) setProposal({value,request:{week,host}});
        else setMessage(hasSermon(week.sermonInfo)?"mcGreetingTarget":"mcMissing");
        return;
      }
      const result=await regenerateScriptGreeting({day:week.day,revision:week.tasks.script?.revision ?? 0,text,host});
      if (!mounted.current) return;
      if ("error" in result && result.error) setMessage(result.error);
      else if ("text" in result && result.text) setProposal({value:result as Proposal,request:{week,host}});
    } catch {if(mounted.current)setMessage("mcAiFailed");}
    finally {running.current=false;setWriting(false);setBusy(false);}
  }

  return <div className={css.greetingWriter}>
    <div>
      <strong>{t("mcGreetingOnlyTitle")}</strong>
      <p>{t(hasSermon(week.sermonInfo)?"mcGreetingOnlyHint":"mcGreetingOnlyWaiting")}</p>
      {!hasSermon(week.sermonInfo) && (week.canSermon && !preview
        ? <Link className={css.hostAction} href={worshipSermonHref(week.day)} prefetch={false}>{locale==="ko"?"말씀 편집으로 이동":"Edit sermon material"}</Link>
        : !week.canSermon && <p>{locale==="ko"?"말씀 담당자에게 제목과 본문 입력을 요청해 주세요.":"Ask the sermon editor to enter the title and passage."}</p>)}
    </div>
    <button type="button" className={css.hostAction} disabled={busy || !hasSermon(week.sermonInfo) || !greetingTarget(text)} onClick={generate}>
      <Sparkles size={16} aria-hidden/>{t(writing?"mcWriting":"mcGreetingOnly")}
    </button>
    {message && <p role="alert" className={css.feedback}>{t(message)}</p>}
    {proposal && <dialog ref={modal} aria-label={t("mcGreetingOnlyTitle")} className={css.rewriteDialog}
      onClose={()=>setProposal(undefined)}>
      <h2>{t("mcGreetingOnlyTitle")}</h2>
      <p>{t("mcGreetingOnlyHint")}</p>
      <div className={css.greetingComparison}>
        <div><small>{t("mcPrevious")}</small><p lang="ko">{proposal.value.before}</p></div>
        <div><small>{t("mcGreetingNew")}</small><p lang="ko">{proposal.value.after}</p></div>
      </div>
      {proposal.value.needsAdsReview && <p role="status" className={css.feedback}>{t("mcGreetingAdsReview")}</p>}
      {!rebased && <p role="alert" className={css.feedback}>{t("mcGreetingConflict")}</p>}
      <div className={css.readTools}>
        <button type="button" className={css.hostAction} onClick={()=>modal.current?.close()}>{t("wwCancel")}</button>
        <button type="button" className={css.save} disabled={!rebased || busy} onClick={()=>{
          if (!rebased) return;
          modal.current?.close();setProposal(undefined);apply(rebased);
        }}>{t("mcGreetingApply")}</button>
      </div>
    </dialog>}
  </div>;
}
