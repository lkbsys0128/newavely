"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import type { MessageKey } from "@/lib/i18n";
import type { Revision, Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { combine, createScript, greeting, greetingTopic, updateGreeting, hostFields, hostSchema, isItem, reorder, scriptIssue, splitScript, type Host, type Scope } from "@/lib/worship-mc";
import { polishCandidates } from "@/lib/worship-mc-polish";
import { CopyScript, ScriptReader } from "./script-reader";
import { RosterFields } from "./roster-fields";
import { hostDraft, scriptHistory } from "./actions";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

export { ScriptReader };

function BatchReview({items, run}: {
  items: ReturnType<typeof polishCandidates>;
  run: (ids: string[]) => void;
}) {
  const {t}=useLanguage();
  const [selected,setSelected]=useState<string[]>([]);
  const limit=Math.min(items.length,12);
  return <details>
    <summary>{t("mcBatch")} · {items.length}</summary>
    {!items.length ? <small>{t("mcNothingToPolish")}</small> : <div className={css.mcInset}>
      <small>{t("mcBatchHint")}</small>
      <button type="button" className={css.hostAction} onClick={()=>setSelected(
        selected.length===limit ? [] : items.slice(0,limit).map(({id})=>id)
      )}>{t(selected.length===limit ? "syncNone" : items.length>12 ? "mcFirstTwelve" : "syncAll")}</button>
      {items.map(({id,phase,title})=>{
        const checked=selected.includes(id);
        return <label key={id} className={css.check}>
          <input type="checkbox" checked={checked} disabled={!checked && selected.length>=limit}
            onChange={()=>setSelected(checked ? selected.filter(value=>value!==id) : [...selected,id])}/>
          <span>{t(phase==="start"?"mcStart":"mcEnd")} · {title}</span>
        </label>;
      })}
      <button type="button" className={css.save} disabled={!selected.length} onClick={()=>run(selected)}>
        {t("mcPolish")} ({selected.length})
      </button>
    </div>}
  </details>;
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
  const topic=greetingTopic({...host,greeting:""});
  const items=approved && text && !stale ? polishCandidates(text,host) : [];
  function update(values:Partial<Host>) {
    const next={...host,...values};
    const patch="title" in values || "passage" in values || "greeting" in values;
    edit(patch?updateGreeting(text,host,next):text,next);
  }
  async function polish(ids:string[]) {
    if (busy || !approved || stale || !materials?.digest || !text || !ids.length) return;
    if (preview) {setMessage("mcAiPreview");return;}
    setBusy(true);
    setMessage("mcPolishing");
    try {
      const result=await hostDraft(day,materials.digest,{...host,source},"all",text,
        {kind:"batch",title:"",body:"",ids});
      if (result.error) {setMessage(result.error);return;}
      if (!result.text || result.text===text) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      setProposal({text:result.text,full:false,canRetain:false});
    } catch {setMessage("mcAiError");}
    finally {setBusy(false);}
  }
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
      const result=rows ? {text:createScript(rows,host,scope,text),error:undefined,canRetain:!scriptIssue(host,text,rows)}
        : await hostDraft(day,materials.digest,{...host,source},scope,text,target?
          {kind:target,title:title.replace(/^\d+\. /,""),body:body.join("\n")}:undefined);
      if ("error" in result && result.error) {setMessage(result.error);return;}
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
    const label=kind==="greeting"?"mcAiGreeting":"mcAi";
    return approved && <button type="button" className={kind==="greeting"?css.hostAction:css.icon}
      aria-label={t(label)} title={t(label)} onClick={()=>generate(kind,index)}>
      <Sparkles aria-hidden size={17}/>{kind==="greeting" && t(label)}
    </button>;
  }
  const issue=text && scriptIssue(host,text,rows);
  if (proposal) return <ScriptReview current={text} proposed={proposal.text} cancel={()=>setProposal(undefined)}
    canRetain={proposal.canRetain} apply={value=>edit(value,proposal.full?{...host,source}:host)}/>;
  return <><div className={css.editor}>
    {canDraft && <AiSkillGuide kind="host"/>}
    {canDraft && !approved && <small>{t("mcUnconfirmed")}</small>}
    {current && week.canImport && !canDraft && <small>{t("mcCheckSources")}</small>}
    <details open={!text}>
      <summary>{t("mcSermon")}</summary>
      <div className={css.hostFields}>
        {field("title","mcTitle")}{field("passage","mcPassage")}
        {sermonInfo && <button type="button" className={css.hostAction} onClick={()=>update(sermonInfo)}>{t("mcRefresh")}</button>}
        <label>{t("mcGreetingText")}
          <input value={host.greeting} placeholder={topic} maxLength={500}
            onChange={e=>update({greeting:e.target.value})}/>
        </label>
        {greeting(host) && <p lang="ko" className={css.mcInset}>{greeting(host)}</p>}
        <div className={css.tools}>
          {host.greeting && topic && <button type="button" className={css.hostAction}
            onClick={()=>update({greeting:""})}>{t("mcRecommend")}</button>}
          {ai("greeting")}
        </div>
        {suggestion && <div className={css.mcInset}><p lang="ko">{suggestion}</p>
          <button type="button" className={css.hostAction} onClick={()=>update({greeting:suggestion})}>{t("mcApply")}</button>
        </div>}
      </div>
    </details>
    <label className={css.check}><input type="checkbox" checked={host.closing}
      onChange={e=>{update({closing:e.target.checked});setScope("all");}}/>{t("mcEnd")}</label>
    {host.closing && <details>
      <summary>{t("mcLists")}</summary>
      <RosterFields key={source} host={host} update={update} day={day} digest={approved?materials?.digest:undefined}
        basis={source} rows={rows} setBusy={setBusy}/>
    </details>}
    {canDraft && <>
      {stale && <p className={css.warning}>{t("mcRecheck")}</p>}
      {host.closing && <div className={css.options}>
        {(["all","start","end"] as const).map(key=><button key={key} type="button" aria-pressed={scope===key}
          onClick={()=>setScope(key)}>{t(key==="all"?"mcAll":key==="start"?"mcStart":"mcEnd")}</button>)}
      </div>}
      <div className={css.tools}>
        <button type="button" className={css.save} onClick={()=>generate()}>{t(text?"wwCompare":approved?"mcMake":"mcMakeEarly")}</button>
      </div>
      {approved && <>{field("instructions","mcRequest")}<small>{t("mcHint")}</small></>}
    </>}
    {current && !week.canImport && <small>{t("wwScriptAccess")}</small>}
    {text && <div className={css.tools}>
      <ScriptReader text={text} day={day} rehearsal/>
      <CopyScript text={text}/>
    </div>}
    {approved && text && !stale && <BatchReview key={JSON.stringify(items)} items={items} run={polish}/>}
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
