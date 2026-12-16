"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Circle, CircleCheck, CircleDashed, Clock3, RefreshCw, X, ExternalLink, FilePenLine, CloudDownload } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { WaveLine } from "@/components/wave-line";
import type { MessageKey } from "@/lib/i18n";
import { groups, isSunday, labels, recentSteps, shiftWeek, stateLabels, states, steps,
  type Step, type Task, type Update, type Week } from "@/lib/weekly-worship";
import { adsConfirmed, draftScript, materialLabel, needsReview, usesAds, type Notice } from "@/lib/worship-materials";
import { hostDraft, worshipAction } from "./actions";
import { ScriptReview } from "./script-review";
import css from "./worship.module.css";

const symbols = { done:CircleCheck, todo:Circle, working:CircleDashed, review:Clock3 };

function fields(task?:Task):Update {
  return {state:task?.state ?? "todo", assignee:task?.assignee ?? "", note:task?.note ?? "", script:task?.script};
}

export function WorshipBoard({initial,current,preview}:{initial:Week;current:string;preview?:Notice[]}) {
  const {locale,t}=useLanguage();
  const [week,setWeek]=useState(initial);
  const demo=useRef<Record<string,Week>>({[initial.day]:initial});
  const [open,setOpen]=useState<Step>();
  const [draft,setDraft]=useState<Update>(fields());
  const [proposal,setProposal]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(false);
  const [notice,setNotice]=useState<MessageKey>();
  const [error,setError]=useState<MessageKey>();
  const {day,tasks,editor}=week;
  const done=steps.filter(key=>tasks[key]?.state==="done" && !needsReview(week,key)).length;
  const {materials,checked}=week;
  const incomplete=materials?.docsError || materials?.driveError || materials?.sheetError;
  const recent=recentSteps(tasks);
  const isCurrent=current===day;
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"UTC",month:"long",day:"numeric",year:"numeric",weekday:locale==="ko"?undefined:"short",
  }).format(new Date(day+"T12:00:00Z"))+(locale==="ko"?" 주일":"");
  const stamp=(task:Pick<Task,"at">)=>new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"America/Los_Angeles",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",
  }).format(new Date(task.at));

  function canLeave() {
    return !open || !editor || JSON.stringify(draft)===JSON.stringify(fields(tasks[open])) || window.confirm(t("wwDiscard"));
  }
  function toggle(key:Step) {
    if (!canLeave()) return;
    setOpen(open===key ? undefined : key);
    setDraft(fields(tasks[key]));
    setProposal(undefined);
    setError(undefined);
    setNotice(undefined);
  }

  async function generate() {
    if (busy || !materials?.digest || !adsConfirmed(week)) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const result=preview ? {text:draftScript(day,materials.digest==="revised"
        ? [...preview,{phase:"start",title:"주차 안내",body:"오늘은 북쪽 주차장을 이용해주세요."}]
        : preview,locale)} : await hostDraft(day,locale,materials.digest);
      if (result.error) setError(result.error);
      else if (result.text === draft.script) setNotice("syncNoChanges");
      else if (draft.script?.trim()) setProposal(result.text);
      else setDraft({...draft,state:"review",script:result.text});
    } catch { setError("wwError"); }
    finally { setBusy(false); }
  }

  async function change(target:string, key?:Step, sync=false) {
    if (busy || !isSunday(target) || (!key && !canLeave())) return;
    setBusy(true);
    setChecking(sync);
    setError(undefined);
    setNotice(undefined);
    try {
      const update=key ? {key, revision:tasks[key]?.revision ?? 0, ...draft,
        basis:week.basis?.[key],digest:preview?undefined:materials?.digest} : undefined;
      let next:Week;
      if (preview) {
        next=demo.current[target] ?? {day:target, editor, tasks:{}};
        if (sync && editor) {
          const digest="revised";
          next={...next,checked:new Date().toISOString(),materials:{...materials,digest,count:preview.length+1},
            basis:{...week.basis,ads:digest,bulletin:digest,adSlides:digest,script:digest}};
          demo.current[target]=next;
        }
        if (key && update && editor) {
          const task:Task={...draft, note:draft.note.trim(), assignee:draft.assignee.trim(),
            revision:update.revision+1, basis:update.basis, at:new Date().toISOString(), who:t("wwDemo")};
          next={...next,tasks:{...next.tasks,[key]:task}};
          demo.current[target]=next;
        }
      } else {
        const result=await worshipAction({day:target,update,sync:sync ? week.sourceRevision ?? 0 : undefined});
        if ("error" in result) {
          if (result.error==="wwForbidden") window.location.replace("/");
          setError(result.error);
          return;
        }
        next=result.week;
        if (day!==target) history.replaceState(history.state,"",target===current?"/worship":"/worship?date="+target);
      }
      setWeek(next);
      setProposal(undefined);
      setOpen(undefined);
      setNotice(key?"wwSaved":day===target?"wwRefreshed":undefined);
    } catch {
      setError("wwError");
    } finally {
      setBusy(false);
      setChecking(false);
    }
  }

  return <div className={css.board} lang={locale} aria-busy={busy} data-editor-active={editor && open ? "true" : undefined}>
    <header>
      <div className={css.top}>
        <h1>{t(isCurrent?"wwTitle":"wwWeek")}</h1>
        {preview && <small>{t("wwDemo")}</small>}
        {!editor && <small>{t("wwReadOnly")}</small>}
        <button className={css.icon} type="button" disabled={busy} onClick={()=>change(day)}
          title={t("wwReload")} aria-label={t("wwReload")}><RefreshCw size={18} aria-hidden /></button>
      </div>
      <div className={css.date}>
        <button type="button" className={css.icon} aria-label={t("wwPrevious")} title={t("wwPrevious")}
          disabled={busy||!isSunday(shiftWeek(day,-1))} onClick={()=>change(shiftWeek(day,-1))}><ChevronLeft aria-hidden /></button>
        <time dateTime={day}>{date}</time>
        <button type="button" className={css.icon} aria-label={t("wwNext")} title={t("wwNext")}
          disabled={busy||!isSunday(shiftWeek(day,1))} onClick={()=>change(shiftWeek(day,1))}><ChevronRight aria-hidden /></button>
      </div>
      {!isCurrent && <button className={css.jump} type="button" disabled={busy} onClick={()=>change(current)}>{t("wwCurrent")}</button>}
      <div className={css.summary}>
        <div><span>{t("wwProgress")}</span><strong>{done} / {steps.length}</strong></div>
        <WaveLine/>
        <b>{Math.round(done/steps.length*100)}%</b>
      </div>
      <div role="progressbar" className={css.track} aria-label={t("wwProgress")} aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length}>
        <div style={{width:(done/steps.length*100)+"%"}}/>
      </div>
      <span className={css.sr} role="status">{notice && t(notice)}</span>
      {(checked || (isCurrent && editor)) && <div className={css.sources}>
        <small>{checked ? <>{t("wwChecked")} <time dateTime={checked}>{stamp({at:checked})} PT</time></> : t("wwUnchecked")}</small>
        {isCurrent && editor && <button type="button" disabled={busy} onClick={()=>change(day,undefined,true)}
          title={t(preview?"wwSampleSync":"wwSync")}>
          <CloudDownload size={16} aria-hidden/>{t(checking?"wwSyncing":"wwSync")}
        </button>}
      </div>}
      {incomplete && <small role="status">{t("wwPartial")}</small>}
      {error && !open && <p role="alert">{t(error)}</p>}
    </header>

    {groups.map(({label,rows},index)=><section key={label} className={css.section}>
      <h2><span>0{index+1}</span>{t(label)}</h2>
      {rows.map(key=>{
        const task=tasks[key];
        const changed=needsReview(week,key);
        const state=changed ? "review" : task?.state ?? "todo";
        const label=materialLabel(week,key);
        const link=week.links?.[key];
        const blocked=Boolean(materials && ((usesAds(key) && !adsConfirmed(week)) || (key==="ads" && materials.sheetError)));
        const Symbol=symbols[state];
        const expanded=open===key;
        const [name,team]=labels[key];
        return <div key={key} className={css.item} data-open={expanded}>
          <button type="button" className={css.row} disabled={busy} aria-expanded={expanded} aria-controls={"prep-"+key}
            data-state={state} onClick={()=>toggle(key)}>
            <Symbol size={20} aria-hidden />
            <span className={css.detail}><strong>{t(name)}</strong>
              <small>{t(team)}{task?.assignee && " · "+task.assignee}</small>
            </span>
            <span className={css.status}>{t(stateLabels[state])}</span>
            <ChevronDown className={css.arrow} size={16} aria-hidden/>
          </button>
          <div id={"prep-"+key} hidden={!expanded}>
            {expanded && <div className={css.panel}>
              <div className={css.source}>
                <span>{t(label)}{key==="ads" && materials?.count && !materials.sheetError ? " · "+materials.count+t("wwCount") : ""}</span>
                {link && <a href={link} target="_blank" rel="noopener noreferrer">{t("wwSource")}<ExternalLink size={14} aria-hidden/></a>}
              </div>
              {changed && <p className={css.warning}>{t("wwChanged")}</p>}
              {editor && blocked && <small>{t("wwCheckAds")}</small>}
              {editor && key==="script" && proposal ? <ScriptReview current={draft.script ?? ""} proposed={proposal}
                cancel={()=>setProposal(undefined)} apply={script=>{
                  setDraft({...draft,script,state:"review"});
                  setProposal(undefined);
                }}/> : editor ? <form onSubmit={event=>{event.preventDefault();void change(day,key);}}>
                <fieldset disabled={busy}>
                  <legend>{t("wwStatus")}</legend>
                  <div className={css.options}>
                    {states.map(value=><button key={value} type="button" disabled={value==="done" && blocked} aria-pressed={draft.state===value}
                      onClick={()=>setDraft({...draft,state:value})}>{t(stateLabels[value])}</button>)}
                  </div>
                  {key==="script" && <>
                    {isCurrent && (week.canImport ?
                      <button className={css.generate} type="button" disabled={!adsConfirmed(week)} onClick={generate}>
                        <FilePenLine size={16} aria-hidden/>{t(draft.script?.trim()?"wwCompare":"wwMakeScript")}</button> :
                      <small>{t("wwScriptAccess")}</small>)}
                    {notice==="syncNoChanges" && <small className={css.unchanged}>{t(notice)}</small>}
                    <label>{t("wwScriptText")}<textarea value={draft.script ?? ""} rows={9} maxLength={30000}
                      required={draft.state==="done"} onChange={event=>{
                        setNotice(undefined);
                        setDraft({...draft,script:event.target.value});
                      }}/></label>
                  </>}
                  <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee} placeholder={t("wwName")}
                    onChange={event=>setDraft({...draft,assignee:event.target.value})}/></label>
                  <label>{t("wwNote")}<textarea maxLength={500} value={draft.note} rows={3} placeholder={t("wwMemoPrompt")}
                    onChange={event=>setDraft({...draft,note:event.target.value})}/></label>
                  {error && <p role="alert">{t(error)}</p>}
                  <div className={css.actions}>
                    <button type="button" aria-label={t("wwCancel")} title={t("wwCancel")} className={css.icon}
                      onClick={()=>toggle(key)}><X size={18} aria-hidden/></button>
                    <button type="submit" className={css.save}
                      disabled={draft.state==="done" && (blocked || (key==="script" && !draft.script?.trim()))}>
                      {t(key==="ads" && draft.state==="done" && materials?.digest?"wwApprove":"wwSave")}
                    </button>
                  </div>
                </fieldset>
              </form> : <>{task?.script && <p>{task.script}</p>}<strong>{t("wwNote")}</strong><p>{task?.note || t("wwNoNote")}</p></>}
              {task && <small>{task.who && task.who+" · "}<time dateTime={task.at}>{stamp(task)} PT</time></small>}
            </div>}
          </div>
        </div>;
      })}
    </section>)}
    {recent.length>0 && <section className={css.recent}>
      <h2>{t("wwRecent")}</h2>
      {recent.map(key=>{
        const task=tasks[key]!;
        return <div key={key}><time dateTime={task.at}>{stamp(task)} PT</time>
          <span>{task.who && task.who+" · "}{t(labels[key][0])} · {t(stateLabels[task.state])}</span></div>;
      })}
    </section>}
  </div>;
}
