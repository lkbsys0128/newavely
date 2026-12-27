"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields, incomplete, type Host } from "@/lib/worship-mc";
import { hostDraft } from "./actions";
import { ScriptText } from "./script-reader";
import css from "./worship.module.css";

type Reading = {text:string; host:Host; canRetain:boolean};
type Result = Reading | {error:MessageKey};

export function WeeklyScript({week,draft,current,preview,reload,edit,compare,ai}:{
  week:Week; draft:Update; current:boolean; preview?:Notice[]; reload:()=>void;
  ai:ReactNode; edit:(reading:Reading)=>void; compare:(reading:Reading)=>void;
}) {
  const {t}=useLanguage();
  const {day,materials,sermonInfo,basis}=week;
  const source=basis?.script;
  const digest=materials?.digest;
  const ready=current && canDraftFromSheet(week) && adsConfirmed(week);
  const previous=draft.script ?? "";
  const [result,setResult]=useState<Result>();
  const [attempt,retry]=useState(0);
  const fields={...hostFields(day,sermonInfo),source:source ?? ""};

  // Keep this read separate from the editor. Viewing the page never dirties a
  // draft, spends AI credits, saves a revision or publishes to the team.
  useEffect(()=>{
    if (!ready || preview || !digest || !source) return;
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
  },[day,digest,source,ready,preview,previous,attempt]);

  if (!ready) return <div className={css.intro}>
    <p role="status">{t(!current?"mcFuture":!week.canImport && adsConfirmed(week)?"mcDraftOnly":previous && materials?.managedAds && !adsConfirmed(week)?"mcWaitReapproval":!canDraftFromSheet(week)?"mcSourceNeed":"mcUnconfirmed")}</p>
    {current && week.canImport && <button type="button" className={css.hostAction} onClick={reload}>{t("wwReload")}</button>}
  </div>;
  const reading=preview
    ? draftFromAnnouncements(preview,fields,"all",previous,true) : result;
  if (!reading) return <>{ai}<p role="status">{t("mcPreparing")}</p></>;
  if ("error" in reading || !reading.text) return <div className={css.intro}>
    {ai}
    <p role="alert">{t("error" in reading ? reading.error : "wwScriptError")}</p>
    <button type="button" className={css.hostAction} onClick={()=>{setResult(undefined);retry(n=>n+1);}}>{t("mcRetry")}</button>
    <button type="button" className={css.hostAction} onClick={reload}>{t("wwReload")}</button>
  </div>;
  const changed=!!previous && previous!==reading.text;
  return <div>
    {ai}
    <details className={css.materialTools}>
      <summary>{t("mcBasic")}</summary>
      {incomplete.test(reading.text) ? <p role="alert">{t("mcCheckOriginal")}</p> :
        <button type="button" className={css.hostAction} onClick={()=>changed ? compare(reading) : edit(reading)}>
          {t(changed?"mcCompare":"mcUseBasic")}
        </button>}
      <ScriptText text={reading.text}/>
    </details>
  </div>;
}
