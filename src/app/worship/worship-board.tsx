"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Circle, CircleCheck, CircleDashed, Clock3, RefreshCw, X, ExternalLink, CloudDownload, ScanSearch } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { WaveLine } from "@/components/wave-line";
import type { MessageKey } from "@/lib/i18n";
import { groups, isSunday, labels, recentSteps, shiftWeek, stateLabels, states, steps,
  type Step, type Task, type Update, type Week } from "@/lib/weekly-worship";
import { adsConfirmed, materialLabel, needsReview, sheetErrorLabel, usesAds, type Notice } from "@/lib/worship-materials";
import { refreshWorshipWeek, setNextWorshipOpen, worshipAction } from "./actions";
import { ScriptEditor, ScriptReader } from "./script-editor";
import css from "./worship.module.css";

const symbols = { done:CircleCheck, todo:Circle, working:CircleDashed, review:Clock3 };

function fields(task?:Task):Update {
  return {state:task?.state ?? "todo", assignee:task?.assignee ?? "", note:task?.note ?? "", script:task?.script, host:task?.host};
}

export function WorshipBoard({initial,current,preview,canDiagnose=false}:{initial:Week;current:string;preview?:Notice[];canDiagnose?:boolean}) {
  const {locale,t}=useLanguage();
  const [week,setWeek]=useState(initial);
  const demo=useRef<Record<string,Week>>({[initial.day]:initial});
  const [open,setOpen]=useState<Step>();
  const [draft,setDraft]=useState<Update>(fields());
  const [verified,setVerified]=useState(false);
  const [busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(false);
  const [refreshFailed,setRefreshFailed]=useState(false);
  const [notice,setNotice]=useState<MessageKey>();
  const [error,setError]=useState<MessageKey>();
  const {day,tasks}=week;
  const editor=week.editor && day>=current;
  const done=steps.filter(key=>tasks[key]?.state==="done" && !needsReview(week,key)).length;
  const {materials,checked}=week;
  const incomplete=materials?.docsError || materials?.driveError || (materials?.sheetError && !materials.sheetIssue);
  const recent=recentSteps(tasks);
  const isCurrent=current===day;
  const early=day>current;
  const nextDay=shiftWeek(day,1);
  const canAdvance=day<current || (isCurrent && week.nextOpen);
  const paused=!!preview || day<current || busy || !!open;
  useEffect(()=>{
    if (paused) return;
    let stopped=false;
    let running=false;
    let timer:number;
    function schedule(delay:number) {
      window.clearTimeout(timer);
      if (!stopped && !document.hidden && navigator.onLine) timer=window.setTimeout(refresh,delay);
    }
    async function refresh() {
      if (stopped || running || document.hidden || !navigator.onLine) return;
      running=true;
      try {
        const result=early ? await worshipAction({day}) : await refreshWorshipWeek();
        if (stopped || document.hidden) return;
        if ("error" in result) {
          if (result.error==="wwForbidden") window.location.replace("/");
          if (result.error==="wwLocked") window.location.replace("/worship");
          setRefreshFailed(true);
          return;
        }
        if (result.week.day!==day || (early && result.week.currentSunday!==current)) {
          window.location.replace("/worship");
          return;
        }
        setWeek(result.week);
        setRefreshFailed(false);
      } catch {
        if (!stopped) setRefreshFailed(true);
      } finally {
        running=false;
        schedule(60_000);
      }
    }
    const resume=()=>schedule(0);
    resume();
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    return ()=>{
      stopped=true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
    };
  },[paused,day,early,current]);
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"UTC",month:"long",day:"numeric",year:"numeric",weekday:locale==="ko"?undefined:"short",
  }).format(new Date(day+"T12:00:00Z"))+(locale==="ko"?" 주일":"");
  const stamp=(task:Pick<Task,"at">)=>new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    timeZone:"America/Los_Angeles",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",
  }).format(new Date(task.at));

  function initialFields(key:Step) {
    const value=fields(tasks[key]);
    if (key==="ads" && needsReview(week,key)) value.state="review";
    return value;
  }
  function canLeave() {
    return !open || !editor || JSON.stringify(draft)===JSON.stringify(initialFields(open)) || window.confirm(t("wwDiscard"));
  }
  function toggle(key:Step) {
    if (!canLeave()) return;
    setOpen(open===key ? undefined : key);
    setDraft(initialFields(key));
    setVerified(false);
    setError(undefined);
    setNotice(undefined);
  }

  async function toggleOpening() {
    if (busy || open || !isCurrent || !week.canManageOpening) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const nextOpen=!week.nextOpen;
      if (preview) {
        demo.current[day]={...week,nextOpen};
        setWeek(demo.current[day]);
      } else {
        const result=await setNextWorshipOpen(nextDay,nextOpen);
        if ("error" in result) setError(result.error);
        else setWeek(result.week);
      }
    } catch { setError("wwError"); }
    finally { setBusy(false); }
  }

  async function change(target:string, key?:Step, sync=false, publish=false) {
    if (busy || !isSunday(target) || (!key && !canLeave())) return;
    setBusy(true);
    setChecking(sync);
    setError(undefined);
    setNotice(undefined);
    try {
      const update=key ? {key, revision:tasks[key]?.revision ?? 0, ...draft,
        ...(key==="script" && {state:publish?"done" as const:"review" as const,reviewed:publish}),
        basis:week.basis?.[key],digest:preview?undefined:materials?.digest} : undefined;
      let next:Week;
      if (preview) {
        next=demo.current[target] ?? {day:target, editor:initial.editor && target>=current, tasks:{}};
        if (sync && editor && early) {
          next={...next,checked:new Date().toISOString(),materials:{sheetPending:true,tab:"sample",sermonZip:"sample"}};
          demo.current[target]=next;
        } else if (sync && editor) {
          const digest="revised";
          next={...next,checked:new Date().toISOString(),materials:{...materials,digest,count:preview.length+1,
              sheetError:undefined,sheetIssue:undefined},
            basis:{...week.basis,ads:digest,bulletin:digest,adSlides:digest,script:digest}};
          demo.current[target]=next;
        }
        if (key && update && editor) {
          const task:Task={...draft,state:update.state,published:publish?draft.script:tasks[key]?.published, note:draft.note.trim(), assignee:draft.assignee.trim(),
            revision:update.revision+1, basis:update.basis, at:new Date().toISOString(), who:t("wwDemo")};
          next={...next,tasks:{...next.tasks,[key]:task},versions:key==="script"?[task,...(next.versions ?? [])]:next.versions};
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
      setRefreshFailed(false);
      setVerified(false);
      if (key==="script" && !publish) setDraft(fields(next.tasks.script));
      else setOpen(undefined);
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
        {!editor && <small>{t(day<current?"wwPast":"wwReadOnly")}</small>}
        <button className={css.icon} type="button" disabled={busy} onClick={()=>change(day)}
          title={t("wwReload")} aria-label={t("wwReload")}><RefreshCw size={18} aria-hidden /></button>
      </div>
      <div className={css.date}>
        <button type="button" className={css.icon} aria-label={t("wwPrevious")} title={t("wwPrevious")}
          disabled={busy||!isSunday(shiftWeek(day,-1))} onClick={()=>change(shiftWeek(day,-1))}><ChevronLeft aria-hidden /></button>
        <time dateTime={day}>{date}</time>
        {canAdvance && isSunday(nextDay) ? <button type="button" className={css.icon} aria-label={t("wwNext")} title={t("wwNext")}
          disabled={busy} onClick={()=>change(nextDay)}><ChevronRight aria-hidden /></button> : <span className={css.icon} aria-hidden/>}
      </div>
      {isCurrent && week.canManageOpening && <label className={css.opening}>
        <input type="checkbox" role="switch" checked={!!week.nextOpen} disabled={busy || !!open}
          onChange={toggleOpening}/>
        {t("wwOpenNext")} <time dateTime={nextDay}>{nextDay.slice(5).replace("-","/")}</time>
      </label>}
      {!isCurrent && <button className={css.jump} type="button" disabled={busy} onClick={()=>change(current)}>{t("wwCurrent")}</button>}
      {early && <small className={css.early}>{t("wwEarlyInfo")}</small>}
      <div className={css.summary}>
        <div><span>{t("wwProgress")}</span><strong>{done} / {steps.length}</strong></div>
        <WaveLine/>
        <b>{Math.round(done/steps.length*100)}%</b>
      </div>
      <div role="progressbar" className={css.track} aria-label={t("wwProgress")} aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length}>
        <div style={{width:(done/steps.length*100)+"%"}}/>
      </div>
      <span className={css.sr} role="status">{notice && t(notice)}</span>
      {(checked || editor || canDiagnose) && <div className={css.sources}>
        <small>{checked ? <>{t("wwChecked")} <time dateTime={checked}>{stamp({at:checked})} PT</time></> : t("wwUnchecked")}</small>
        {canDiagnose && <a href={"/worship?date="+day+"&diagnose=1"} target="_blank" rel="noopener noreferrer">
          <ScanSearch size={16} aria-hidden/>{t("wwDiagnose")}
        </a>}
        {editor && <button type="button" disabled={busy} onClick={()=>change(day,undefined,true)}
          title={t(preview?"wwSampleSync":"wwSync")}>
          <CloudDownload size={16} aria-hidden/>{t(checking?"wwSyncing":"wwSync")}
        </button>}
      </div>}
      {materials?.sheetIssue && <p className={css.sheetWarning} role="status">{t(sheetErrorLabel(materials.sheetIssue))}</p>}
      {incomplete && <small role="status">{t("wwPartial")}</small>}
      {refreshFailed && day>=current && <small role="status">{t("wwRefreshFailed")}</small>}
      {error && !open && <p role="alert">{t(error)}</p>}
    </header>

    {groups.map(({label,rows},index)=><section key={label} className={css.section}>
      <h2><span>0{index+1}</span>{t(label)}</h2>
      {rows.map(key=>{
        const task=tasks[key];
        const changed=needsReview(week,key);
        const state=changed ? "review" : task?.state ?? "todo";
        const label=early && key==="ads" ? "wwAdsLater" : materialLabel(week,key);
        const found=label==="wwReady" || label==="wwDraft" || label==="wwPublished" ||
          label==="wwTab" || label==="wwZip" || label==="wwSheet";
        const link=key==="ads" && !isCurrent ? undefined : week.links?.[key];
        const blocked=key==="ads" ? Boolean(materials?.sheetError || !materials?.digest)
          : Boolean((early || materials) && usesAds(key) && !adsConfirmed(week));
        const Symbol=symbols[state];
        const expanded=open===key;
        const [name,team]=labels[key];
        const controls=expanded && editor && <>
            <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee} placeholder={t("wwName")}
              onChange={event=>setDraft({...draft,assignee:event.target.value})}/></label>
            <label>{t("wwNote")}<textarea maxLength={500} value={draft.note} rows={3} placeholder={t("wwMemoPrompt")}
              onChange={event=>setDraft({...draft,note:event.target.value})}/></label>
            <HealthInputHint className="full-width" />
            {notice==="wwSaved" && <small role="status">{t(notice)}</small>}
            {error && <p role="alert">{t(error)}</p>}
            <div className={css.actions}>
              <button type="button" aria-label={t("wwCancel")} title={t("wwCancel")} className={css.icon}
                onClick={()=>toggle(key)}><X size={18} aria-hidden/></button>
              <button type="submit" className={css.save}
                disabled={key!=="script" && draft.state==="done" && blocked}>
                {t(key==="script"?"mcSave":key==="ads" && draft.state==="done" && materials?.digest?"wwApprove":"wwSave")}
              </button>
            </div>
          </>;
        return <div key={key} className={css.item} data-open={expanded}>
          <button type="button" className={css.row} disabled={busy} aria-expanded={expanded} aria-controls={"prep-"+key}
            data-state={state} onClick={()=>toggle(key)}>
            <Symbol size={20} aria-hidden />
            <span className={css.detail}><strong>{t(name)}</strong>
              <small>{t(team)}{task?.assignee && " · "+task.assignee}
                {found && state!=="done" && <> · {t(label)}{key==="ads" && materials?.count ? " "+materials.count+t("wwCount") : ""}</>}
              </small>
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
              {changed && !(key==="ads" && blocked) && <p className={css.warning}>{t("wwChanged")}</p>}
              {editor && blocked && key!=="ads" && (early || key!=="script") && <small>{t(early?"wwAdsLater":"wwCheckAds")}</small>}
              {key==="script" && (task?.published && !changed && adsConfirmed(week)
                ? <ScriptReader text={task.published} day={day}/> : <small>{t("mcNoScript")}</small>)}
              {editor ? <form onSubmit={event=>{event.preventDefault();void change(day,key);}}>
                <fieldset disabled={busy}>
                  {key==="script" ? <ScriptEditor key={task?.revision} week={week} current={isCurrent} preview={preview}
                    draft={draft} busy={busy} setBusy={setBusy} setDraft={value=>{setDraft(value);setError(undefined);}}
                    clean={JSON.stringify(draft)===JSON.stringify(fields(task))}
                    publish={()=>change(day,key,false,true)}>{controls}</ScriptEditor> : <>
                  <legend>{t("wwStatus")}</legend>
                  <div className={css.options}>
                    {states.map(value=><button key={value} type="button" disabled={value==="done" && blocked} aria-pressed={draft.state===value}
                      onClick={()=>setDraft({...draft,state:value})}>{t(stateLabels[value])}</button>)}
                  </div>
                  {key==="ads" && !blocked && draft.state==="done" && materials?.digest && <label className={css.check}>
                    <input required type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>
                    {t("mcDate")} · {day}</label>}
                  {controls}
                  </>}
                </fieldset>
              </form> : <><strong>{t("wwNote")}</strong><p>{task?.note || t("wwNoNote")}</p></>}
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
