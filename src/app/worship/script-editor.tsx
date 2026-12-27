"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import type { MessageKey } from "@/lib/i18n";
import type { Revision, Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { combine, greetingTopic, updateGreeting, hostFields, hostSchema, isItem, scriptIssue, splitScript, type Host, type ScriptPosition } from "@/lib/worship-mc";
import { pendingRoster } from "@/lib/worship-rosters";
import type { Fallback } from "@/lib/worship-script-ai";
import { ScriptWriter, type ScriptSample } from "./script-writer";
import { CopyScript, ScriptText } from "./script-reader";
import { scriptHistory } from "./actions";
import { WeeklyScript } from "./weekly-script";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

export { ScriptReader } from "./script-reader";

type Props={
  week:Week; current:boolean; preview?:Notice[]; sample?:ScriptSample; draft:Update; clean:boolean;
  error?:MessageKey; position?:ScriptPosition; save:()=>void; sync:()=>void; reload:()=>void;
  onOverwrite:(next:Week,issues:Fallback[])=>void; refreshBasis:(week:Week)=>void;
  busy:boolean; setBusy:(busy:boolean)=>void; setDraft:(draft:Update)=>void; publish:()=>void;
  closePublished:()=>void;
};

export function ScriptEditor({week,current,preview,sample,draft,clean,busy,onOverwrite,refreshBasis,
  setBusy,setDraft,publish,save,sync,reload,error,position,closePublished}:Props) {
  const {t}=useLanguage();
  const {day,materials,sermonInfo}=week;
  const host=hostSchema.safeParse(draft.host).data ?? hostFields(day,sermonInfo);
  const text=draft.script ?? "";
  const sections=splitScript(text);
  const approved=current && canDraftFromSheet(week) && adsConfirmed(week);
  const stale=!!text && (host.source!==week.basis?.script || text.includes(pendingRoster));
  const rows=preview && materials?.digest==="revised" ? [...preview.slice(0,1),
    {phase:"start" as const,title:"주차 안내",body:"오늘은 북쪽 주차장을 이용해주세요."},...preview.slice(1)] : preview;
  const published=!!week.tasks.script?.published && week.tasks.script.state==="done" && !stale && approved;
  const [editing,setEditing]=useState(published && clean);
  const [before,setBefore]=useState(draft);
  const [versions,setVersions]=useState<Revision[]>();
  const [historyError,setHistoryError]=useState(false);
  const [proposal,setProposal]=useState<{text:string;host:Host;canRetain:boolean}>();
  const top=useRef<HTMLDivElement>(null);
  const feedbackRef=useRef<HTMLParagraphElement>(null);
  const target=useRef<HTMLTextAreaElement>(null);
  const issue=text && !stale ? scriptIssue(host,text) : undefined;
  const ready=clean && draft.state==="review" && !issue && !stale && !!text && approved;
  const problem=position && sections[position.phase].filter(isItem)[position.number-1]?.split("\n")[0];
  useEffect(()=>{
    if (error) feedbackRef.current?.scrollIntoView({block:"nearest"});
  },[error]);

  function edit(script:string,fields=host) {
    setDraft({...draft,script,host:fields,state:"review"});
    setProposal(undefined);
  }
  function begin() {
    setBefore(draft);
    setEditing(true);
    requestAnimationFrame(()=>{
      const element=target.current ?? top.current;
      element?.focus({preventScroll:true});
      element?.scrollIntoView({block:"start"});
    });
  }
  function cancel() {
    if (published && before.state==="done") {
      closePublished();
      return;
    }
    if (JSON.stringify(before)!==JSON.stringify(draft) && !window.confirm(t("wwDiscard"))) return;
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

  const writer=approved && <ScriptWriter dirty={!clean} onOverwrite={onOverwrite} sample={sample}
    week={week} preview={rows} busy={busy} setBusy={setBusy} previous={text} stale={stale}
    apply={(next,value,fields)=>{refreshBasis(next);edit(value,fields);setEditing(false);}}/>;
  const refreshNeeded=error && ["wwChanged","wwCheckAds","wwSheetChanged","wwConflict"].includes(error);
  const feedback=(error || issue) && <p ref={feedbackRef} className={css.feedback} role="alert">
    {problem && <strong>{problem} · </strong>}{t(error || issue!)}
    {refreshNeeded && approved && <button type="button" className={css.hostAction} onClick={reload}>{t("wwReload")}</button>}
  </p>;
  if (proposal) return <ScriptReview current={text} proposed={proposal.text}
    cancel={()=>setProposal(undefined)} canRetain={proposal.canRetain}
    apply={value=>edit(value,proposal.host)}/>;

  if (!approved || (!editing && (!text || stale))) return <>
    <WeeklyScript ai={writer} week={week} draft={draft} current={current} preview={rows}
      reload={canDraftFromSheet(week) || materials?.managedAds?reload:sync}
      edit={reading=>edit(reading.text,reading.host)} compare={setProposal}/>
    {feedback}
    {text && <details className={css.materialTools}>
      <summary>{t("mcPrevious")}</summary><ScriptText text={text}/>
    </details>}
  </>;

  if (editing) return <div className={css.hostEditor} ref={top} tabIndex={-1}>
    <div className={css.hostToolbar}>
      <span>{t("mcEdit")}</span>
      <button type="button" className={css.hostAction} onClick={cancel}>{t("mcCancelEdit")}</button>
      <button type="button" className={css.save} disabled={clean || !text.trim() || text.length>30000}
        onClick={save}>{t("mcSave")}</button>
    </div>
    {feedback}
    {(["start","end"] as const).map(phase=>sections[phase].length>0 && <section key={phase} className={css.scriptBody}>
      {sections.end.length>0 && <h3>{t(phase==="start"?"mcStart":"mcEnd")}</h3>}
      {sections[phase].map((block,i)=>{
        if (phase==="start" && i===1 && !isItem(block)) return <label key={i}>
          {t("mcGreetingText")}
          <input lang="ko" maxLength={500} value={host.greeting} placeholder={greetingTopic(host)}
            onChange={e=>{
              const next={...host,greeting:e.target.value};
              edit(updateGreeting(text,host,next),next);
            }}/>
        </label>;
        const heading=isItem(block)?block.split("\n")[0]:"";
        const body=heading?block.slice(heading.length+1):block;
        const flagged=position?.phase===phase && heading && heading===problem;
        return <label key={i} data-flagged={flagged || undefined}>
          {heading}
          <textarea lang="ko" aria-label={heading || t(phase==="start"?"mcStart":"mcEnd")+" "+(i+1)}
            ref={flagged?target:undefined} rows={Math.min(12,Math.max(2,body.split("\n").length+Math.floor(body.length/36)))}
            defaultValue={body===" "?"":body} onChange={e=>{
              // Keep an empty block in place while typing. Blank lines separate script sections.
              const value=e.target.value.replace(/\n{2,}/g,"\n").replace(/^\n|\n$/g,"") || " ";
              const next=sections[phase].map((b,j)=>i===j?(heading?heading+"\n":"")+value:b);
              edit(phase==="start"?combine(next,sections.end):combine(sections.start,next));
            }}/>
        </label>;
      })}
    </section>)}
    <details className={css.materialTools}>
      <summary>{t("mcHandoff")}</summary>
      <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee}
        onChange={e=>setDraft({...draft,assignee:e.target.value,state:"review"})}/></label>
      <label>{t("wwNote")}<textarea rows={2} maxLength={500} value={draft.note}
        onChange={e=>setDraft({...draft,note:e.target.value,state:"review"})}/></label>
    </details>
  </div>;

  return <div className={css.hostEditor} ref={top} tabIndex={-1}>
    <div className={css.hostToolbar}>
      <span>{t(clean?"mcSavedDraft":"mcUnsaved")}</span>
      <CopyScript text={text}/>
      <button type="button" className={css.hostAction} onClick={begin}>{t("edit")}</button>
      {!clean && <button type="button" className={css.save} onClick={save}>{t("mcSave")}</button>}
      {ready && <button type="button" className={css.save} onClick={()=>{
        if (window.confirm(t("mcRelease"))) publish();
      }}>{t("mcPublish")}</button>}
    </div>
    {feedback}
    <details className={css.regenerate}>
      <summary>{t("mcRegenerate")}</summary>
      {writer}
      <AiSkillGuide kind="host"/>
    </details>
    <ScriptText text={text}/>
    {week.tasks.script?.script && <details className={css.materialTools}
      onToggle={e=>{if (e.currentTarget.open && !versions) void history();}}>
      <summary>{t("mcHistory")}</summary>
      {historyError && <p role="alert">{t("wwError")}</p>}
      {versions?.map(v=><details key={v.revision}>
        <summary>v{v.revision} · {v.who} · {new Date(v.at).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})} PT {v.state==="done" && t("wwPublished")}</summary>
        <p lang="ko">{v.script}</p>
        <button type="button" className={css.hostAction} onClick={()=>{
          if (window.confirm(t("mcRestoreAsk"))) edit(v.script ?? "",v.host ?? hostFields(day,sermonInfo));
        }}>{t("mcRestore")}</button>
      </details>)}
      {!preview && (versions?.at(-1)?.revision ?? 0)>1 &&
        <button type="button" className={css.hostAction} onClick={()=>history(true)}>{t("mcMore")}</button>}
    </details>}
  </div>;
}
