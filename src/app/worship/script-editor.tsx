"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, BookOpen, Copy, Minus, Plus, Sparkles, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import type { MessageKey } from "@/lib/i18n";
import type { Revision, Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { combine, createScript, hostFields, hostSchema, isItem, reorder, scriptIssue, splitScript, type Host, type Scope } from "@/lib/worship-mc";
import { hostDraft, scriptHistory } from "./actions";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

function CopyScript({text}:{text:string}) {
  const {t}=useLanguage();
  const [status,setStatus]=useState<MessageKey>();
  return <>
    <button type="button" className={css.icon} title={t("mcCopy")} aria-label={t("mcCopy")}
      onClick={async()=>{try {await navigator.clipboard.writeText(text);setStatus("mcCopied");} catch {setStatus("wwError");}}}>
      <Copy size={18} aria-hidden/>
    </button>
    {status && <small role="status">{t(status)}</small>}
  </>;
}

export function ScriptReader({text,day}:{text:string;day:string}) {
  const {t}=useLanguage();
  const dialog=useRef<HTMLDialogElement>(null);
  const [size,setSize]=useState(24);
  const [phase,setPhase]=useState<"start"|"end">("start");
  const sections=splitScript(text);
  return <>
    <button type="button" className={css.generate} onClick={()=>dialog.current?.showModal()}>
      <BookOpen size={18} aria-hidden/>{t("mcRead")}
    </button>
    <dialog ref={dialog} className={css.reader} aria-label={t("mcRead")} onClick={e=>{
      if (e.target===e.currentTarget) dialog.current?.close();
    }}>
      <div>
        <header>
          <div className={css.tools}>
            <time>{day}</time>
            <CopyScript text={text}/>
            <button type="button" className={css.icon} disabled={size<=18} aria-label={t("mcSmaller")} title={t("mcSmaller")} onClick={()=>setSize(size-2)}><Minus size={18}/></button>
            <button type="button" className={css.icon} disabled={size>=40} aria-label={t("mcLarger")} title={t("mcLarger")} onClick={()=>setSize(size+2)}><Plus size={18}/></button>
            <button type="button" className={css.icon} aria-label={t("wwCancel")} title={t("wwCancel")} onClick={()=>dialog.current?.close()}><X size={20}/></button>
          </div>
          {!!sections.end.length && <div className={css.options}>
            {(["start","end"] as const).map(key=><button key={key} type="button" aria-pressed={phase===key}
              onClick={()=>{setPhase(key);dialog.current?.scrollTo(0,0);}}>{t(key==="start"?"mcStart":"mcEnd")}</button>)}
          </div>}
        </header>
        <article lang="ko" style={{fontSize:size}}>
          {sections[phase].map((block,i)=><section key={i}>
            {block.split("\n").map((line,j)=>j===0 && isItem(block) ? <strong key={j}>{line}</strong>
              : <p key={j} className={/^\[.+\]$/.test(line)?css.cue:undefined}>{line}</p>)}
          </section>)}
        </article>
      </div>
    </dialog>
  </>;
}

type Props={week:Week;current:boolean;preview?:Notice[];draft:Update;clean:boolean;children:ReactNode;
  busy:boolean;setBusy:(busy:boolean)=>void;setDraft:(draft:Update)=>void;publish:()=>void};

export function ScriptEditor({week,current,preview,draft,clean,busy,setBusy,setDraft,publish,children}:Props) {
  const {t}=useLanguage();
  const {day,materials,sermonInfo}=week;
  const [scope,setScope]=useState<Scope>("all");
  const [message,setMessage]=useState<MessageKey>();
  const [versions,setVersions]=useState<Revision[]>();
  const [proposal,setProposal]=useState<{text:string;full:boolean;canRetain:boolean}>();
  const [suggestion,setSuggestion]=useState<string>();
  const [confirmed,setConfirmed]=useState(false);
  const host=hostSchema.safeParse(draft.host).data ?? hostFields(day,sermonInfo);
  const text=draft.script ?? "";
  const sections=splitScript(text);
  const canDraft=current && canDraftFromSheet(week);
  const approved=canDraft && adsConfirmed(week);
  const source=week.basis?.script ?? "";
  const stale=Boolean(text && source!==host.source);
  const rows=preview && materials?.digest==="revised" ? [...preview.slice(0,1),
    {phase:"start" as const,title:"주차 안내",body:"오늘은 북쪽 주차장을 이용해주세요."},...preview.slice(1)] : preview;

  function edit(script:string,fields=host) {
    setConfirmed(false);
    setMessage(undefined);
    setProposal(undefined);
    setSuggestion(undefined);
    setDraft({...draft,script,host:fields,state:"review"});
  }
  function update(values:Partial<Host>) {edit(text,{...host,...values});}
  function replace(phase:"start"|"end",blocks:string[]) {
    return phase==="start"?combine(blocks,sections.end):combine(sections.start,blocks);
  }
  async function generate(target?:"start"|"end"|"greeting",index=0) {
    if (busy || !canDraft || !materials?.digest || (target && !approved)) return;
    if (target && preview) {setMessage("mcAiPreview");return;}
    setBusy(true);
    setMessage(undefined);
    try {
      const [title,...body]=target && target!=="greeting"?sections[target][index].split("\n"):[""];
      const full=!target && scope==="all";
      const result=rows ? {text:createScript(rows,host,scope,text),canRetain:!scriptIssue(host,text,rows)}
        : await hostDraft(day,materials.digest,{...host,source},scope,text,target?
          {kind:target,title:title.replace(/^\d+\. /,""),body:body.join("\n")}:undefined);
      if (result.error) {setMessage(result.error);return;}
      if (target==="greeting") {setSuggestion(result.text);return;}
      const next=target?replace(target,sections[target].map((b,i)=>i===index?title+"\n"+result.text:b)):result.text;
      if (!next || next.length>30000) setMessage("wwScriptError");
      else if (next===text) {
        if (stale && full) update({source});
        setMessage("syncNoChanges");
      } else if (text) setProposal({text:next,full,canRetain:full && stale && "canRetain" in result && !!result.canRetain});
      else edit(next,{...host,source});
    } catch {setMessage("wwError");}
    finally {setBusy(false);}
  }
  async function history(more=false) {
    setBusy(true);
    try {
      const page=preview?week.versions ?? []:await scriptHistory(day,more?versions?.at(-1)?.revision:undefined);
      if (!page) throw new Error();
      setVersions(more?[...(versions ?? []),...page]:page);
      if (!page.length) setMessage("syncNoChanges");
    } catch {setMessage("wwError");}
    finally {setBusy(false);}
  }
  function field(key:keyof Omit<Host,"closing"|"prayer">,label:MessageKey) {
    return <label>{t(label)}<input value={host[key]} maxLength={500} onChange={e=>update({[key]:e.target.value})}/></label>;
  }
  function ai(kind:"start"|"end"|"greeting",index?:number) {
    return approved && <button type="button" className={css.icon} aria-label={t("mcAi")} title={t("mcAi")}
      onClick={()=>generate(kind,index)}><Sparkles size={17}/></button>;
  }
  const issue=text && scriptIssue(host,text,rows);
  if (proposal) return <ScriptReview current={text} proposed={proposal.text} cancel={()=>setProposal(undefined)}
    canRetain={proposal.canRetain} apply={value=>edit(value,proposal.full?{...host,source}:host)}/>;
  return <><div className={css.editor}>
    <HealthInputHint className="full-width" />
    {canDraft && <AiSkillGuide kind="host"/>}
    {canDraft && !approved && <small>{t("mcUnconfirmed")}</small>}
    {current && week.canImport && !canDraft && <small>{t("mcCheckSources")}</small>}
    <details open={!text}>
      <summary>{t("mcSermon")}</summary>
      {field("title","mcTitle")}{field("passage","mcPassage")}
      {sermonInfo && <button type="button" className={css.generate} onClick={()=>update(sermonInfo)}>{t("mcRefresh")}</button>}
      <div className={css.tools}>{field("greeting","mcGreetingText")}{ai("greeting")}</div>
      {suggestion && <p>{suggestion} <button type="button" onClick={()=>update({greeting:suggestion})}>{t("mcApply")}</button></p>}
    </details>
    <label className={css.check}><input type="checkbox" checked={host.closing}
      onChange={e=>{update({closing:e.target.checked});setScope("all");}}/>{t("mcEnd")}</label>
    {host.closing && <details>
      <summary>{t("mcLists")}</summary>
      <small>{t("mcNamesHint")}</small>
      {field("birthdays","mcBirth")}{field("guests","mcGuests")}{field("graduates","mcGraduates")}
      {field("range","mcRange")}{field("readers","mcReaders")}
      <label className={css.check}><input type="checkbox" checked={host.prayer} onChange={e=>update({prayer:e.target.checked})}/>{t("mcPray")}</label>
    </details>}
    {canDraft && <>
      {stale && <p className={css.warning}>{t("mcRecheck")}</p>}
      {host.closing && <div className={css.options}>
        {(["all","start","end"] as const).map(key=><button key={key} type="button" aria-pressed={scope===key}
          onClick={()=>setScope(key)}>{t(key==="all"?"mcAll":key==="start"?"mcStart":"mcEnd")}</button>)}
      </div>}
      <div className={css.tools}>
        <button type="button" className={css.save} onClick={()=>generate()}>{t(text?"wwCompare":approved?"mcMake":"mcMakeEarly")}</button>
        {text && <CopyScript text={text}/>}
      </div>
      {approved && <>{field("instructions","mcRequest")}<small>{t("mcHint")}</small></>}
    </>}
    {current && !week.canImport && <small>{t("wwScriptAccess")}</small>}
    {message && <p role="status">{t(message)}</p>}
    {(["start","end"] as const).map(phase=>sections[phase].length>0 && <section key={phase}>
      <h3>{t(phase==="start"?"mcStart":"mcEnd")}</h3>
      {sections[phase].map((block,i)=>{
        const numbered=isItem(block);
        const heading=numbered?block.split("\n")[0]:"";
        const body=numbered?block.slice(heading.length+1):block;
        const list=sections[phase];
        return <div key={i}>
          {numbered && <div className={css.tools}>
            <strong lang="ko">{heading}</strong>
            {!/생일|새가족|명단|통독|수료|선교사/.test(heading) && ai(phase,i)}
            {([-1,1]).map(d=><button type="button" className={css.icon} key={d} disabled={!isItem(list[i+d])}
              aria-label={t(d<0?"mcUp":"mcDown")} title={t(d<0?"mcUp":"mcDown")}
              onClick={()=>edit(replace(phase,reorder(list,i,d)))}>{d<0?<ArrowUp size={17}/>:<ArrowDown size={17}/>}</button>)}
          </div>}
          <textarea lang="ko" aria-label={heading || t("wwScriptText")+" "+(i+1)}
            rows={Math.min(10,Math.max(2,body.split("\n").length+Math.floor(body.length/36)))}
            value={body} onChange={e=>{
              const value=e.target.value.replace(/\n{2,}/g,"\n");
              edit(replace(phase,list.map((b,j)=>i===j?(heading?heading+"\n":"")+value:b)));
            }}/>
        </div>;
      })}
    </section>)}
    <details>
      <summary>{t("mcRaw")}</summary>
      <textarea lang="ko" aria-label={t("mcRaw")} value={text} maxLength={30000} rows={10}
        onChange={e=>edit(e.target.value)}/>
    </details>
    {issue && <p className={css.warning}>{t(issue)}</p>}
    {week.tasks.script && <details key={week.tasks.script.revision} onToggle={e=>{if (e.currentTarget.open && versions?.[0]?.revision!==week.tasks.script?.revision) void history();}}>
      <summary>{t("mcHistory")}</summary>
      {versions?.map(v=><details key={v.revision}>
        <summary>v{v.revision} · {v.who} · {new Date(v.at).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})} PT {v.state==="done" && t("wwPublished")}</summary>
        <p lang="ko">{v.script}</p>
        <button type="button" onClick={()=>{if (window.confirm(t("mcRestoreAsk"))) edit(v.script ?? "",v.host ?? hostFields(day,sermonInfo));}}>{t("mcRestore")}</button>
      </details>)}
      {!preview && (versions?.at(-1)?.revision ?? 0)>1 && <button type="button" onClick={()=>history(true)}>{t("mcMore")}</button>}
    </details>}
    {approved && text && !issue && draft.state!=="done" && (clean && source===host.source ? <>
      <label className={css.check}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t("mcConfirm")}</label>
      <button type="button" className={css.save} disabled={!confirmed} onClick={()=>{if (window.confirm(t("mcRelease"))) publish();}}>{t("mcPublish")}</button>
    </> : <small>{t(host.source===source?"mcReview":"wwChanged")}</small>)}
  </div>{children}</>;
}
