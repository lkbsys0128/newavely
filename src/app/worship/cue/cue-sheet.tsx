"use client";

import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";

import { PageShare } from "@/components/prayer-share";

import { TitleHelp } from "@/components/page-help-button";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Mic, Pencil } from "lucide-react";
import { formatClockTime } from "@/lib/clock-time";
import { useLanguage } from "@/components/language-provider";
import { startVisiblePolling } from "@/lib/visible-polling";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { cueHref, worshipHref, worshipTeams, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { cueFocusKey, worshipCues, worshipCueGaps, worshipCuePeople, type CueSources } from "@/lib/worship-cue";
import { cueShareText } from "@/lib/content-share-text";
import { displayCueFocus, pointRoles, teamPositions, type CueRoster } from "@/lib/worship-cue-personal";
import { usePointMode } from "./use-point-mode";
import { CueGuidance, CueTimeline } from "./cue-timeline";
import { readCue } from "./actions";
import { CueAssigneeOptions } from "./cue-assignee-options";
import { MyCueNavigation } from "./my-cue-navigation";
import { CueViewEditor } from "./cue-view-editor";
import { CueEditor } from "./cue-editor";
import board from "../worship.module.css";
import css from "./cue.module.css";

export function CueSheet({ initial, preview, canEditPrayer, myNames = [], roster }: {initial: CueSources; roster?: CueRoster; myNames?: string[]; canEditPrayer?: boolean; preview?: WorshipPreviewParams}) {
  const { t, locale } = useLanguage();
  const [data,setData] = useState(initial);
  const [failed,setFailed] = useState(false);
  const [focusValue,setFocusValue] = useState<string>();
  const [showPoints, setShowPoints] = useState(true);
  const [selectedCue,setSelectedCue] = useState<string>();
  const [editing,setEditing] = useState<"order" | "view" | false>(false);
  const [dirty,setDirty] = useState(false);
  const [saved,setSaved] = useState(false);
  const {day,current,early,team,cueSettings} = data;
  useUnsavedDraftGuard(dirty, t("wwDiscard"));
  useEffect(()=>{
    if (preview || editing || day < current || data.shared) return;
    let disposed = false;
    const stop = startVisiblePolling(async()=>{
      if (disposed || !navigator.onLine) return 60_000;
      const result = await readCue(day).catch(()=>"failed" as const);
      if (disposed) return null;
      if (result==="failed") { setFailed(true); return 120_000; }
      if (result==="denied" || result==="locked" || result.current!==current) {
        window.location.replace(result==="denied" ? "/" : cueHref());
        return null;
      }
      setFailed(false);
      setData(result);
      return 60_000;
    },60_000);
    return ()=>{ disposed=true; stop(); };
  },[day,current,preview,editing,data.shared]);
  const previous=shiftWeek(day,-1), next=shiftWeek(day,1);
  const cues=worshipCues(data);
  const currentCueIndex=cues.findIndex(cue=>cueFocusKey(cue)===selectedCue);
  function selectCue(index:number) {
    const target=cues[index];
    if (!target) return;
    const key=cueFocusKey(target);
    setSelectedCue(key);
    requestAnimationFrame(()=>document.getElementById("worship-"+key)?.scrollIntoView({block:"center"}));
  }
  const clock = (value?: string) => formatClockTime(value, locale, "cue");
  const view = (value: string) => displayCueFocus(cues, myNames, roster?.roles ?? [], cueSettings?.edits.views, value);
  const mine = view("mine");
  const focus = focusValue === undefined || focusValue === "mine" ? mine : view(focusValue);
  const { mode, choose } = usePointMode(roster?.preferenceKey, !!focus, !!roster?.lead && focus?.value === "mine");
  const roleNames = {host:"wwMC",music:"wwBand",slides:"wwAdSlides",ads:"wwAds",sermonSlides:"wwSermonSlides"} as const;
  const roleText = roster?.roles.map(role => t(roleNames[role])).join(" · ");
  const people = worshipCuePeople(cues);
  const assigned = focus ? cues.filter(cue => focus.primary.has(cueFocusKey(cue))) : [];
  const firstCue = assigned[0];
  const navigateMine = focus?.value === "mine" && assigned.length > 1;
  const gaps = worshipCueGaps(data, cues).filter(gap => !focus || focus.gaps.has(gap));
  const Editor = editing === "view" ? CueViewEditor : CueEditor;
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    month:"long",day:"numeric",weekday:"short",timeZone:"UTC",...(day.slice(0,4)!==current.slice(0,4) && {year:"numeric"}),
  }).format(new Date(day));
  return <section data-pwa-managed data-pwa-blocked={!!editing || dirty} className={`${board.board} ${css.sheet}`} lang={locale}>
    <nav className={board.workspaceNav}>
      <Link href={worshipHref(data.shared ? {} : {team},data.shared ? undefined : day,preview)} prefetch={false}><ArrowLeft size={16} aria-hidden />
        {t(team && !data.shared ? worshipTeams[team].title : "wwBackToBoard")}</Link>
      {day!==current && <Link prefetch={false} href={cueHref(current,preview)}>{t("wwCurrent")}</Link>}
    </nav>
    <div data-help-row className={board.workspaceHeader}>
      <h1>{t("cueTitle")}<TitleHelp /></h1>
      <div className={board.date}>
        {!data.shared && isSunday(previous) && <Link className={board.icon} href={cueHref(previous,preview)} aria-label={t("wwPrevious")} prefetch={false}><ChevronLeft size={18}/></Link>}
        <time dateTime={day}>{date}</time>
        {!data.shared && (next<=current || (early && next===shiftWeek(current,1))) && isSunday(next)
          ? <Link className={board.icon} href={cueHref(next,preview)} aria-label={t("wwNext")} prefetch={false}><ChevronRight size={18}/></Link>
          : <span className={board.icon}/>}
      </div>
    </div>
    <div className={css.meta}>
      <small>{preview && t("wwDemo")+" · "}{t("cuePT")}{cues.length > 0 && " · "+clock(cues[0].start)+" – "+clock(cues.at(-1)?.end)}
        {data.draft && " · "+t("cueDraft")}{!data.time && !cueSettings?.edits.time && " · "+t("cueDefault")}</small>
      {!editing && !preview && <PageShare title={t("cueTitle")} description={t("shareInternal")} text={cueShareText(data,cues,t,clock)} buildLink={origin=>new URL(cueHref(day),origin).href} />}
      {cueSettings?.editable && !editing && <button className="secondary-button" type="button"
        onClick={() => { setSaved(false); setEditing("order"); }}><Pencil size={16} aria-hidden />{t("cueEdit")}</button>}
    </div>
    {saved && <p role="status">{t("cueEditSaved")}</p>}
    {editing && cueSettings ? <Editor source={data} myNames={myNames} initialFocus={focus?.viewKey ? focus.value : undefined} settings={cueSettings} preview={!!preview}
      onDirty={() => setDirty(true)}
      onCancel={() => {
        if (dirty && !window.confirm(t("wwDiscard"))) return;
        setDirty(false);
        setEditing(false);
      }}
      onSave={(next, selected?: string) => {
        if (selected) setFocusValue(selected);
        setData(previous => ({ ...previous, cueSettings: next }));
        setDirty(false);
        setEditing(false);
        setSaved(true);
      }} /> : <>
    <section className={css.focus} aria-label={t("cueFocus")}>
      <div className={css.focusControls}>
        <label>
          <span>{t("cueFocus")}</span>
          <select value={focus?.value ?? ""} onChange={event => setFocusValue(event.target.value)}>
            <option value="">{t("cueFocusAll")}</option>
            {mine && !mine.viewKey && <option value="mine">{t("cueMine")} · {roleText}</option>}
            <CueAssigneeOptions people={people} myNames={myNames} />
            <optgroup label={t("pointPositions")}>
              {Object.entries(teamPositions).map(([key,label]) => <option key={key} value={"crew:"+key}>{t(label)}</option>)}
            </optgroup>
          </select>
        </label>
        {cueSettings?.editable && <button type="button" className={css.previewButton}
          aria-label={t("cueViewEdit")} onClick={() => { setSaved(false); setEditing("view"); }}>
          <Pencil size={15} aria-hidden />{t("cueViewShort")}
        </button>}
        {firstCue && !navigateMine && <a className={css.focusJump} href={"#worship-" + cueFocusKey(firstCue)}>
          <ChevronDown size={16} aria-hidden />{t("cueFocusFirst")} · {clock(firstCue.start)}
        </a>}
      </div>
      <CueGuidance focus={focus} guides={cueSettings?.edits.guides} />
    </section>
    {navigateMine && <MyCueNavigation items={assigned} />}
    {gaps.length > 0 && <section className={css.gaps} aria-labelledby="worship-cue-gaps">
      <h2 id="worship-cue-gaps"><CircleAlert size={16} aria-hidden />{t("cueMissing")}</h2>
      <ul>{gaps.map(gap => <li key={gap}>{t(gap)}</li>)}</ul>
    </section>}
    {failed && <p role="status">{t("wwRefreshFailed")}</p>}
    {cues.length > 0 && <div className={css.cueNavigator} role="group" aria-label={t("uiCueFocusLine")}>
      <label>{t("uiCueFocusLine")}<select value={currentCueIndex<0?"":String(currentCueIndex)} onChange={event=>event.target.value===""?setSelectedCue(undefined):selectCue(Number(event.target.value))}>
        <option value="">{t("uiCueClear")}</option>
        {cues.map((cue,index)=><option key={cue.id} value={index}>{clock(cue.start)} · {cue.label || t(cue.title)}</option>)}
      </select></label>
      <button type="button" aria-label={t("uiCuePrev")} disabled={currentCueIndex<=0} onClick={()=>selectCue(currentCueIndex-1)}><ChevronLeft size={18} aria-hidden /></button>
      <button type="button" aria-label={t("uiCueNext")} disabled={currentCueIndex>=cues.length-1} onClick={()=>selectCue(currentCueIndex+1)}><ChevronRight size={18} aria-hidden /></button>
    </div>}
    <div className={css.legend}>
      <span><Mic aria-hidden size={15}/>{t("cueMicRoles")}</span>
      <label className={board.opening}>
        <input type="checkbox" role="switch" checked={showPoints} onChange={event => setShowPoints(event.target.checked)} />
        {t("cueRunPoints")}
      </label>
    </div>
    {showPoints && <div className={css.modes}>
      <div className={css.modeButtons} role="group" aria-label={t("pointView")}>
        {([["all","pointAll"],["focus","pointFocus"],["only","pointOnly"]] as const).map(([value,label]) => <button key={value} type="button"
          data-mode={value} aria-pressed={mode === value} disabled={!focus && value !== "all"} onClick={() => choose(value)}>
          {t(label)}
        </button>)}
      </div>
      <span role="status">{!focus ? t("pointSelect") : mode === "all" ? t("pointAllHint")
        : !pointRoles(focus).length ? t("pointNoMatch")
        : mode === "only" ? t("pointOnlyHint") : t("pointFocusHint")}</span>
    </div>}
    <CueTimeline mode={mode} showPoints={showPoints} data={data} cues={cues} focus={focus} preview={preview} canEditPrayer={canEditPrayer} selectedCue={selectedCue} />
    </>}
  </section>;
}
