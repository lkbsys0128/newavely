"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, canPrepareScript, scriptSource, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields, incomplete, sermonGreetingPlaceholder, hasSermon, type Host } from "@/lib/worship-mc";
import { preparePendingScript } from "./prepare-script";
import { hostDraft } from "./actions";
import { ScriptText } from "./script-reader";
import css from "./worship.module.css";

type Reading = {text:string; host:Host; canRetain:boolean};
type Result = Reading | {error:MessageKey};

export function WeeklyScript({week,draft,current,preview,reload,edit,compare,ai}:{
  week:Week; draft:Update; current:boolean; preview?:Notice[]; reload:()=>void;
  ai:ReactNode; edit:(reading:Reading)=>void; compare:(reading:Reading)=>void;
}) {
  const {t,locale}=useLanguage();
  const ko=locale==="ko";
  const {day,materials,sermonInfo}=week;
  const source=scriptSource(week);
  const digest=materials?.digest;
  const confirmed=adsConfirmed(week);
  const ready=current && canPrepareScript(week);
  const [loading,setLoading]=useState(false);
  const preparing=useRef(false);
  const previous=draft.script ?? "";
  const [result,setResult]=useState<Result>();
  const [attempt,retry]=useState(0);
  const fields={...hostFields(day,sermonInfo),source:source ?? ""};

  // Keep this read separate from the editor. Viewing the page never dirties a
  // draft, spends AI credits, saves a revision or publishes to the team.
  useEffect(()=>{
    if (!confirmed || !ready || preview || !digest || !source) return;
    let active=true;
    const timer=window.setTimeout(()=>{
      void hostDraft(day,digest,{...hostFields(day),source},"all",previous,undefined,true)
        .then(value=>{
          if (!active) return;
          if ("host" in value && value.host) setResult(value);
          else setResult({error:("error" in value && value.error) || "wwScriptError"});
        }).catch(()=>{if (active) setResult({error:"wwError"});});
    },0);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[day,digest,source,confirmed,ready,preview,previous,attempt]);

  async function prepareBasic() {
    if (!source || preparing.current) return;
    preparing.current=true;
    setLoading(true);
    try {
      setResult(preview ? draftFromAnnouncements(preview,fields,"all",previous,false,!!materials?.managedAds)
        : await preparePendingScript(day,source,previous));
    } catch {setResult({error:"wwError"});}
    finally {preparing.current=false;setLoading(false);}
  }

  if (!ready) return <div className={css.intro}>
    <p role="status">{t(!current?"mcFuture":!week.canImport && adsConfirmed(week)?"mcDraftOnly":previous && materials?.managedAds && !confirmed?"mcWaitReapproval":!canDraftFromSheet(week)?"mcSourceNeed":"mcUnconfirmed")}</p>
    {current && week.canImport && <button type="button" className={css.hostAction} onClick={reload}>{t("wwReload")}</button>}
  </div>;
  if (!confirmed && !result) return <div className={css.intro}>
    {ai}
    <button type="button" className={css.hostAction} disabled={loading} onClick={prepareBasic}>{loading ? t("mcPreparing") : previous ? (ko?"변경된 광고 비교":"Compare announcements")
      : t("mcBasicDraft")}</button>
  </div>;
  const reading=preview && confirmed
    ? draftFromAnnouncements(preview,fields,"all",previous,true) : result;
  if (!reading) return <>{ai}<p role="status">{t("mcPreparing")}</p></>;
  if ("error" in reading || !reading.text) return <div className={css.intro}>
    {ai}
    <p role="alert">{t("error" in reading ? reading.error : "wwScriptError")}</p>
    <button type="button" className={css.hostAction} disabled={loading} onClick={()=>{
      if (!confirmed) {void prepareBasic();return;}
      setResult(undefined);retry(n=>n+1);
    }}>{loading ? t("mcPreparing") : t("mcRetry")}</button>
    <button type="button" className={css.hostAction} onClick={reload}>{t("wwReload")}</button>
  </div>;
  const changed=!!previous && previous!==reading.text;
  return <div>
    {ai}
    <details className={css.materialTools} open={!confirmed || !!previous}>
      <summary>{t("mcBasic")}</summary>
      {confirmed && incomplete.test(hasSermon(reading.host) ? reading.text : reading.text.replace(sermonGreetingPlaceholder,"")) ? <p role="alert">{t("mcCheckOriginal")}</p> :
        <button type="button" className={css.hostAction} onClick={()=>changed ? compare(reading) : edit(reading)}>
          {changed ? t("mcCompare") : previous ? (ko?"현재 문구로 최신 광고 확인":"Confirm matching copy") : t("mcUseBasic")}
        </button>}
      <ScriptText text={reading.text}/>
    </details>
  </div>;
}
