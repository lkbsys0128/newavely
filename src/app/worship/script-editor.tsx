"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowRight, Sparkles, ChevronDown, PencilLine } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { EditorSectionNav } from "@/components/editor-section-nav";
import { AiSkillGuide } from "@/components/ai-skill-guide";
import type { MessageKey } from "@/lib/i18n";
import type { Revision, Update, Week } from "@/lib/weekly-worship";
import { adsConfirmed, canDraftFromSheet, type Notice } from "@/lib/worship-materials";
import { combine, draftFromAnnouncements, greeting, greetingTopic, updateGreeting, hostFields, hostSchema, isItem, reorder, scriptIssue, splitScript, type Host, type Scope } from "@/lib/worship-mc";
import { pendingRoster } from "@/lib/worship-rosters";
import { polishCandidates } from "@/lib/worship-mc-polish";
import { CopyScript, ScriptText } from "./script-reader";
import { hostDraft, scriptHistory } from "./actions";
import { WeeklyScript } from "./weekly-script";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

export { ScriptReader } from "./script-reader";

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

type Props={week:Week;current:boolean;preview?:Notice[];draft:Update;clean:boolean;saved:boolean;error?:MessageKey;save:()=>void;sync:()=>void;reload:()=>void;
  busy:boolean;setBusy:(busy:boolean)=>void;setDraft:(draft:Update)=>void;publish:()=>void};

export function ScriptEditor({week,current,preview,draft,clean,busy,setBusy,setDraft,publish,save,sync,reload,saved,error}:Props) {
  const {t}=useLanguage();
  const {day,materials,sermonInfo}=week;
  const [scope,setScope]=useState<Scope>("all");
  const [message,setMessage]=useState<MessageKey>();
  const [versions,setVersions]=useState<Revision[]>();
  const [proposal,setProposal]=useState<{text:string;fields?:Host;canRetain:boolean;whole?:boolean}>();
  const [suggestion,setSuggestion]=useState<string>();
  const [confirmed,setConfirmed]=useState(false);
  const host=hostSchema.safeParse(draft.host).data ?? hostFields(day,sermonInfo);
  const text=draft.script ?? "";
  const sections=splitScript(text);
  const [stage,setStage]=useState(saved ? "review" : draft.state==="done" && clean && adsConfirmed(week) && week.tasks.script?.published && week.tasks.script.basis===week.basis?.script ? "edit" : "read");
  const [manual,setManual]=useState(false);
  const [expandSermon,setExpandSermon]=useState(()=>!(host.title.trim() && host.passage.trim()));
  const top=useRef<HTMLDivElement>(null);
  const feedback=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{
    if (message || error) feedback.current?.scrollIntoView({block:"nearest"});
  },[message,error]);
  function show(next:string) {
    setStage(next);
    if (next!=="edit") setManual(false);
    setMessage(undefined);
    setConfirmed(false);
    requestAnimationFrame(()=>{
      top.current?.focus({preventScroll:true});
      top.current?.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  const canDraft=current && canDraftFromSheet(week);
  const approved=canDraft && adsConfirmed(week);
  const source=week.basis?.script ?? "";
  const waitingNames=text.includes(pendingRoster);
  const stale=Boolean(text && (source!==host.source || (approved && waitingNames)));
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
  async function writeScript() {
    if (!approved || busy || !materials?.digest) return;
    if (preview) {setMessage("mcAiPreview");return;}
    setBusy(true);
    setMessage("mcWriting");
    try {
      const result=await hostDraft(day,materials.digest,{...hostFields(day),source},"all","",{kind:"script"});
      if ("error" in result && result.error) {setMessage(result.error);return;}
      if (!("host" in result) || !result.host || !result.text) {setMessage("mcAiFailed");return;}
      if (result.text===text && result.host.source===host.source) {setMessage("syncNoChanges");return;}
      if (text) {
        setMessage(undefined);
        setProposal({text:result.text,fields:result.host,canRetain:false,whole:true});
      } else {
        edit(result.text,result.host);
        show("read");
      }
    } catch {setMessage("mcAiFailed");}
    finally {setBusy(false);}
  }
  async function polish(ids:string[]) {
    if (busy || !approved || stale || !materials?.digest || !text || !ids.length) return;
    if (preview) {setMessage("mcAiPreview");return;}
    setBusy(true);
    setMessage("mcPolishing");
    try {
      const result=await hostDraft(day,materials.digest,{...host,source},"all",text,
        {kind:"batch",title:"",body:"",ids});
      if ("error" in result && result.error) {setMessage(result.error);return;}
      if (!result.text || result.text===text) {setMessage("syncNoChanges");return;}
      setMessage(undefined);
      setProposal({text:result.text,canRetain:false});
    } catch {setMessage("mcAiError");}
    finally {setBusy(false);}
  }
  function replace(phase:"start"|"end",blocks:string[]) {
    return phase==="start"?combine(blocks,sections.end):combine(sections.start,blocks);
  }
  async function generate(target?:"start"|"end"|"greeting",index=0) {
    if (busy || !approved || !materials?.digest) return;
    if (target && preview) {setMessage("mcAiPreview");return;}
    setBusy(true);
    setMessage(undefined);
    try {
      const [title,...body]=target && target!=="greeting"?sections[target][index].split("\n"):[""];
      const selection=stale || !text || !host.closing ? "all" : scope;
      const full=!target && selection==="all";
      const result=rows ? draftFromAnnouncements(rows,{...host,source},selection,text,approved)
        : await hostDraft(day,materials.digest,{...host,source},selection,text,target?
          {kind:target,title:title.replace(/^\d+\. /,""),body:body.join("\n")}:undefined);
      if ("error" in result && result.error) {setMessage(result.error);return;}
      if (target==="greeting") {setSuggestion(result.text);return;}
      const fields="host" in result ? result.host : host;
      const next=target?replace(target,sections[target].map((b,i)=>i===index?title+"\n"+result.text:b)):result.text;
      if (!next || next.length>30000) setMessage("wwScriptError");
      else if (next===text) {
        if (!target && JSON.stringify(fields)!==JSON.stringify(host)) edit(next,fields);
        setMessage("syncNoChanges");
      } else if (text) setProposal({text:next,fields,canRetain:full && stale && "canRetain" in result && !!result.canRetain});
      else {edit(next,fields);show("edit");}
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
  const issue=text && (waitingNames ? (approved?"mcNames":"mcPendingNames") : scriptIssue(host,text,rows));
  const ready=approved && text && !stale && !issue && clean && draft.state==="review";
  const sermonReady=!!(host.title.trim() && host.passage.trim());
  const final=clean && draft.state==="done" && !stale && adsConfirmed(week) && !!week.tasks.script?.published;
  const reviewTitle=!clean?"mcSaveTitle":final?"mcFinalTitle":ready?"mcShareTitle":"mcSavedTitle";
  function reviewHint():MessageKey {
    if (!clean) return "mcSaveHint";
    if (final) return "mcFinalHint";
    if (!current) return "mcFuture";
    if (!week.canImport) return "wwScriptAccess";
    if (!canDraft) return "mcSourceNeed";
    if (!approved) return "mcWait";
    if (stale) return "mcRecheck";
    return issue || "mcShareHint";
  }
  const stageLabels=[
    {id:"setup",label:t("mcSetup")}, {id:"edit",label:t("mcEdit")}, {id:"review",label:t("mcFinish")},
  ];
  const feedbackText=error || (message==="mcSermonLoaded" ? undefined : message);
  const aiHelp=<>
    <AiSkillGuide kind="host"/>
    {field("instructions","mcRequest")}
  </>;
  const handoff=<div className={css.hostFields}>
      <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee} placeholder={t("wwName")}
        onChange={event=>setDraft({...draft,assignee:event.target.value})}/></label>
      <label>{t("wwNote")}<textarea maxLength={500} value={draft.note} rows={3} placeholder={t("wwMemoPrompt")}
        onChange={event=>setDraft({...draft,note:event.target.value})}/></label>
    </div>;
  const saveDraft=<button type="button" className={css.save} onClick={save} disabled={clean}>{t("mcSave")}</button>;
  const copy=text && <div className={css.readTools}>
    <CopyScript text={text} labelled/>
  </div>;
  const writer=approved && <div className={css.writer}>
    <button type="button" className={css.generate} disabled={busy} onClick={writeScript}>
      <Sparkles aria-hidden size={18}/>{t(message==="mcWriting"?"mcWriting":text?"mcRewrite":"mcWrite")}
    </button>
    <small>{t(preview?"mcAiPreview":"mcWriteHint")}</small>
    {stage==="read" && feedbackText && <p className={css.feedback} role={message==="mcWriting"?"status":"alert"}>{t(feedbackText)}</p>}
  </div>;
  if (stage==="read" && !proposal) return <>
    <WeeklyScript ai={writer} save={save} week={week} clean={clean} draft={draft} current={current} preview={rows} reload={canDraft?reload:sync}
      edit={reading=>{
        if (reading.text!==text || reading.host.source!==host.source || !clean ||
          reading.host.range!==host.range || reading.host.prayer!==host.prayer) edit(reading.text,reading.host);
        show("edit");
      }}
      compare={reading=>setProposal({text:reading.text,fields:reading.host,canRetain:reading.canRetain})}/>
    {!approved && feedbackText && <p role="alert">{t(feedbackText)}</p>}
  </>;
  if (proposal?.whole && proposal.fields) return <div>
    <p className={css.feedback}>{t("mcReviewAi")}</p>
    <div className={css.readTools}>
      <button type="button" className={css.save} onClick={()=>{edit(proposal.text,proposal.fields);show("read");}}>{t("mcUseAi")}</button>
      <button type="button" className={css.hostAction} onClick={()=>{setProposal(undefined);show(stage);}}>{t("wwKeepScript")}</button>
    </div>
    <details className={css.materialTools}><summary>{t("mcPrevious")}</summary><ScriptText text={text}/></details>
    <ScriptText text={proposal.text}/>
  </div>;
  if (proposal) return <ScriptReview current={text} proposed={proposal.text}
    cancel={()=>{setProposal(undefined);show(stage);}}
    canRetain={proposal.canRetain} apply={value=>{edit(value,proposal.fields ?? host);show("edit");}}/>;
  return <div className={`${css.editor} ${css.hostEditor}`} ref={top} tabIndex={-1}>
    <button type="button" className={css.hostAction} onClick={()=>show("read")}>{t("mcBackRead")}</button>
    {saved && (stage==="setup" || stage==="review" && ready) && <small className={css.saved} role="status">{t("mcDraftSaved")}</small>}
    {text && <EditorSectionNav label={t("wwScriptText")} sections={stageLabels} value={stage} onChange={show} disabled={busy}/>}
    {stage==="setup" && <div key="setup" className={css.stage}>
      <div className={css.intro}>
        <h2>{t(!sermonReady?"mcMissingSermon":"mcReviseTitle")}</h2>
        <p>{t(!current?"mcFuture":!week.canImport?"wwScriptAccess":!canDraft?"mcSourceNeed":
          !approved?"mcUnconfirmed":!sermonReady?"mcGreetingHint":"mcCompareHint")}</p>
        {current && week.canImport && !canDraft &&
          <button type="button" className={css.save} onClick={sync}>{t("mcLoadSources")}</button>}
      </div>
      <div className={css.sermon}>
        {sermonReady && <>
          <div className={css.reference}><strong>{host.title}</strong><span>{host.passage}</span></div>
          <p lang="ko">{greeting(host)}</p>
        </>}
        <details className={css.fold} open={expandSermon} onToggle={event=>setExpandSermon(event.currentTarget.open)}>
          <summary><PencilLine size={16} aria-hidden/>{t(sermonReady?"mcEditGreeting":"mcSermon")}<ChevronDown size={16} aria-hidden/></summary>
          <div className={css.hostFields}>
            <div className={css.pair}>{field("title","mcTitle")}{field("passage","mcPassage")}</div>
            {sermonInfo && (sermonInfo.title!==host.title || sermonInfo.passage!==host.passage) &&
              <button type="button" className={css.hostAction} onClick={()=>{update(sermonInfo);setMessage("mcSermonLoaded");}}>
                {t("mcRefresh")}
              </button>}
            {message==="mcSermonLoaded" && <small className={css.saved} role="status">{t(message)}</small>}
            <label>{t("mcGreetingText")}
              <input value={host.greeting} placeholder={topic} maxLength={500}
                onChange={e=>update({greeting:e.target.value})}/>
            </label>
            {host.greeting && topic && <button type="button" className={css.hostAction}
              onClick={()=>update({greeting:""})}>{t("mcRecommend")}</button>}
            {approved && <details>
              <summary>{t("mcAiGreeting")}</summary>
              {aiHelp}
              <button type="button" className={css.hostAction} disabled={!sermonReady} onClick={()=>generate("greeting")}>
                <Sparkles aria-hidden size={16}/>{t("mcSuggest")}
              </button>
              {suggestion && <div className={css.mcInset}><p lang="ko">{suggestion}</p>
                <button type="button" className={css.hostAction} onClick={()=>update({greeting:suggestion})}>{t("mcApply")}</button>
              </div>}
            </details>}
          </div>
        </details>
      </div>
      {canDraft && text && host.closing && !stale && <div>
        <small>{t("mcScope")}</small>
        <div className={css.options}>
          {(["all","start","end"] as const).map(key=><button key={key} type="button" aria-pressed={scope===key}
            onClick={()=>setScope(key)}>{t(key==="all"?"mcAll":key==="start"?"mcStart":"mcEnd")}</button>)}
        </div>
      </div>}
      {stale && canDraft && <p className={css.warning}>{t("mcRecheck")}</p>}
      <div className={css.next}>
        {text && <button type="button" className={css.hostAction} onClick={()=>show("edit")}>{t("mcBackEdit")}</button>}
        {approved && <button type="button" className={css.save} onClick={()=>generate()}>
          {t("mcCompare")}<ArrowRight size={17} aria-hidden/>
        </button>}
      </div>
      {!text && !clean && <button className={css.hostAction} type="button" onClick={save}>{t("mcSave")}</button>}
    </div>}
    {stage==="edit" && <div key="edit" className={css.stage}>
      <div className={css.intro}>
        <h2>{t("mcEditTitle")}</h2>
        <p>{t(!text?"mcEmptyEdit":waitingNames?(approved?"mcNames":"mcPendingNames"):stale?"mcRecheck":"mcEditHint")}</p>
        {!text && <button type="button" className={css.hostAction} onClick={()=>show("setup")}>{t("mcSaveReturn")}</button>}
        {writer}
        {copy}
      </div>
      {stale && canDraft && <button type="button" className={css.hostAction} onClick={()=>show("setup")}>{t("mcCompare")}</button>}
      {approved && text && !stale && <details className={css.fold}>
        <summary><Sparkles size={16} aria-hidden/>{t("mcAssist")}<ChevronDown size={16} aria-hidden/></summary>
        <div className={css.hostFields}>
          {aiHelp}
          <BatchReview key={JSON.stringify(items)} items={items} run={polish}/>
          <details>
            <summary>{t("mcOne")}</summary>
            {(["start","end"] as const).map(phase=>sections[phase].map((block,i)=>{
              const heading=block.split("\n")[0];
              return isItem(block) && !/생일|새\s*가족|명단|통독|완독|수료|선교사/.test(heading) &&
                <button key={phase+i} type="button" className={css.hostAction} onClick={()=>generate(phase,i)}>
                  {t(phase==="start"?"mcStart":"mcEnd")} · {heading} · {t("mcPolish")}
                </button>;
            }))}
          </details>
        </div>
      </details>}
      {!manual && (["start","end"] as const).map(phase=>sections[phase].length>0 && <section key={phase} className={css.scriptBody}>
        <h3>{t(phase==="start"?"mcStart":"mcEnd")}</h3>
        {sections[phase].map((block,i)=>{
          const numbered=isItem(block);
          const heading=numbered?block.split("\n")[0]:"";
          const body=numbered?block.slice(heading.length+1):block;
          const list=sections[phase];
          return <div key={i}>
            {numbered && <div className={css.tools}>
              <strong lang="ko">{heading}</strong>
              {([-1,1]).map(d=>isItem(list[i+d]) && <button type="button" className={css.hostAction} key={d}
                aria-label={heading+" "+t(d<0?"mcUp":"mcDown")}
                onClick={()=>edit(replace(phase,reorder(list,i,d)))}>
                {d<0?<ArrowUp size={15} aria-hidden/>:<ArrowDown size={15} aria-hidden/>}{t(d<0?"mcUp":"mcDown")}
              </button>)}
            </div>}
            <textarea lang="ko" aria-label={heading || t(phase==="start"?"mcStart":"mcEnd")+" "+(i+1)}
              rows={Math.min(10,Math.max(2,body.split("\n").length+Math.floor(body.length/36)))}
              value={body} onChange={e=>{
                const value=e.target.value.replace(/\n{2,}/g,"\n");
                edit(replace(phase,list.map((b,j)=>i===j?(heading?heading+"\n":"")+value:b)));
              }}/>
          </div>;
        })}
      </section>)}
      <details className={css.fold} open={manual || !text} onToggle={e=>setManual(e.currentTarget.open)}>
        <summary>{t("mcRaw")}<ChevronDown size={16} aria-hidden/></summary>
        <textarea lang="ko" aria-label={t("mcRaw")} value={text} maxLength={30000} rows={10}
          onChange={e=>edit(e.target.value)}/>
      </details>
      {issue && !waitingNames && <p className={css.warning}>{t(issue)}</p>}
      <div className={css.next}>
        <button type="button" className={css.save} disabled={!text.trim()} onClick={()=>show("review")}>{t("mcGoReview")}<ArrowRight size={17} aria-hidden/></button>
      </div>
    </div>}
    {stage==="review" && <div key="review" className={css.stage}>
      <div className={css.intro}>
        <h2>{t(reviewTitle)}</h2>
        <p>{t(reviewHint())}</p>
        {!final && copy}
      </div>
      <details className={css.fold}>
        <summary>{t("mcHandoff")}<ChevronDown size={16} aria-hidden/></summary>
        {handoff}
      </details>
      {ready && <label className={css.check}><input type="checkbox" checked={confirmed}
        onChange={e=>setConfirmed(e.target.checked)}/>{t("mcConfirm")}</label>}
      <div className={`editor-save-bar ${css.next}`}>
        <button type="button" className={css.hostAction} onClick={()=>show(stale && canDraft?"setup":"edit")}>
          {t(stale && canDraft?"mcCompare":"mcBackEdit")}</button>
        {!clean && saveDraft}
        {ready && <button type="button" className={css.save} disabled={!confirmed}
          onClick={()=>{if (window.confirm(t("mcRelease"))) publish();}}>{t("mcPublish")}</button>}
      </div>
    </div>}
    {feedbackText && <p ref={feedback} className={css.feedback} role={error?"alert":"status"}>{t(feedbackText)}</p>}
    {week.tasks.script && <details className={css.fold} key={week.tasks.script.revision} onToggle={e=>{if (e.currentTarget.open && versions?.[0]?.revision!==week.tasks.script?.revision) void history();}}>
      <summary>{t("mcHistory")}<ChevronDown size={16} aria-hidden/></summary>
      {versions?.map(v=><details key={v.revision}>
        <summary>v{v.revision} · {v.who} · {new Date(v.at).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})} PT {v.state==="done" && t("wwPublished")}</summary>
        <p lang="ko">{v.script}</p>
        <button type="button" onClick={()=>{if (window.confirm(t("mcRestoreAsk"))) {edit(v.script ?? "",v.host ?? hostFields(day,sermonInfo));show(v.script?"edit":"setup");}}}>{t("mcRestore")}</button>
      </details>)}
      {!preview && (versions?.at(-1)?.revision ?? 0)>1 && <button type="button" onClick={()=>history(true)}>{t("mcMore")}</button>}
    </details>}
  </div>;
}
