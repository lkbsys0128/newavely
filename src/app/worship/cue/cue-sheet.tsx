"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Mic, Monitor } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { startVisiblePolling } from "@/lib/visible-polling";
import { isSunday, labels, shiftWeek, type Step } from "@/lib/weekly-worship";
import { cueHref, worshipHref, worshipTaskView, worshipTeams, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { worshipCues, type CueSources } from "@/lib/worship-cue";
import { readCue } from "./actions";
import board from "../worship.module.css";
import css from "./cue.module.css";

function Preparation({ data, cues, preview }: {data: CueSources; cues: ReturnType<typeof worshipCues>; preview?: WorshipPreviewParams}) {
  const { t } = useLanguage();
  const sermon = cues.some(cue=>cue.title==="cueSermon" && !cue.waiting);
  const music = cues.some(cue=>cue.title==="cuePraise" && !cue.waiting);
  const ads = !!data.ads?.some(a=>a.phase==="start");
  const stages: [Step, boolean, MessageKey][] = [
    ["sermon",sermon,data.publishedOnly ? "cueWaitPublished" : "cueWaitSermon"],
    ["music",music,"cueWaitSongs"],
    ["ads",ads,data.sheetFailed ? "cueSheetFailed" : "cueWaitAds"],
    ["sermonSlides",sermon && !!data.slides?.sermonSlides,sermon ? "cueWaitSlides" : "cueWaitSource"],
    ["adSlides",ads && !!data.slides?.adSlides,ads ? "cueWaitSlides" : "cueWaitSourceAds"],
    ["bulletin",!!data.order?.length && !data.draft && sermon && music && ads,sermon && music && ads ? "cueWaitBulletin" : "cueWaitBulletinBasis"],
    ["script",ads && !!data.script,ads && sermon ? "cueWaitScript" : "cueHostBasis"],
  ];
  const visible = stages.filter(([step]) => !data.team || (worshipTeams[data.team].tasks as readonly Step[]).includes(step));
  return <details className={css.prep}>
    <summary>{t("cuePrep")}<ChevronDown size={16} aria-hidden /></summary>
    <ol>{visible.map(([step,ready,hint])=><li key={step}>
      <Link prefetch={false} href={worshipHref(worshipTaskView(step),data.day,preview)}>
        <strong>{t(step==="script" ? "wwScriptText" : labels[step][0])}</strong>
        <span>{t(ready ? "cueReady" : !data.canAds && ["ads","adSlides","bulletin","script"].includes(step) ? "cueRestricted" : hint)}</span>
        <ChevronRight size={16} aria-hidden />
      </Link>
    </li>)}</ol>
  </details>;
}

function NoticeList({ rows, other=false }: {rows: CueSources["ads"]; other?: boolean}) {
  const { t } = useLanguage();
  if (!rows?.length) return null;
  return <details className={css.notices}>
    <summary>{t(other ? "cueOther" : "cueAdsList")} · {rows.length}<ChevronDown size={16} aria-hidden /></summary>
    <ol>{rows.map((notice,i)=><li key={i}>
      <strong>{notice.title}</strong><p>{notice.body}</p>
      {notice.url?.startsWith("https://") && <a href={notice.url} target="_blank" rel="noopener noreferrer">{t("bulletinCalendarLink")}</a>}
    </li>)}</ol>
  </details>;
}

export function CueSheet({ initial, preview }: {initial: CueSources; preview?: WorshipPreviewParams}) {
  const { t, locale } = useLanguage();
  const [data,setData] = useState(initial);
  const [failed,setFailed] = useState(false);
  const {day,current,early,team} = data;
  useEffect(()=>{
    if (preview || day < current) return;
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
  },[day,current,preview]);
  const previous=shiftWeek(day,-1), next=shiftWeek(day,1);
  const cues=worshipCues(data);
  const date=new Intl.DateTimeFormat(locale==="ko"?"ko-KR":"en-US",{
    month:"long",day:"numeric",weekday:"short",timeZone:"UTC",...(day.slice(0,4)!==current.slice(0,4) && {year:"numeric"}),
  }).format(new Date(day));
  return <section className={`${board.board} ${css.sheet}`} lang={locale}>
    <nav className={board.workspaceNav}>
      <Link href={worshipHref({team},day,preview)} prefetch={false}><ArrowLeft size={16} aria-hidden />
        {t(team ? worshipTeams[team].title : "wwBackToBoard")}</Link>
      {day!==current && <Link prefetch={false} href={cueHref(current,preview)}>{t("wwCurrent")}</Link>}
    </nav>
    <div className={board.workspaceHeader}>
      <h1>{t("cueTitle")}</h1>
      <div className={board.date}>
        {isSunday(previous) && <Link className={board.icon} href={cueHref(previous,preview)} aria-label={t("wwPrevious")} prefetch={false}><ChevronLeft size={18}/></Link>}
        <time dateTime={day}>{date}</time>
        {(next<=current || (early && next===shiftWeek(current,1))) && isSunday(next)
          ? <Link className={board.icon} href={cueHref(next,preview)} aria-label={t("wwNext")} prefetch={false}><ChevronRight size={18}/></Link>
          : <span className={board.icon}/>}
      </div>
    </div>
    <div className={css.meta}>
      <small>{preview && t("wwDemo")+" · "}{t("cuePT")} · {cues[0].start.slice(0,5)} – {cues.at(-1)?.start.slice(0,5)}
        {data.draft && " · "+t("cueDraft")}{!data.time && " · "+t("cueDefault")}</small>
      <Preparation data={data} cues={cues} preview={preview} />
    </div>
    {failed && <p role="status">{t("wwRefreshFailed")}</p>}
    <p className={css.legend}><Mic aria-hidden size={15}/>{t("cueMicRoles")}</p>
    <div className={css.columns} aria-hidden>
      <span>{t("cueTime")}</span><span>{t("cueRun")}</span><span>{t("cuePerson")}</span>
      <span>{t("cueMic")}</span><span>{t("cueScreen")}</span><span>{t("cueNote")}</span>
    </div>
    <ol className={css.timeline} aria-label={t("cueRun")}>
      {cues.map(cue=><li className={css.row} key={cue.title}>
        <div className={css.time}>
          <time dateTime={cue.start}>{cue.start.slice(0,5)}{!cue.start.endsWith(":00") && <sup>{cue.start.slice(5)}</sup>}</time>
          {cue.seconds>0 && <small>{cue.runtime}</small>}
        </div>
        <div className={css.content}>
          <h2>{t(cue.title)}</h2>
          {cue.title!=="cuePrepare" && cue.lines?.map((line,i)=><div key={i}>{cue.title==="cuePraise" && (i+1)+". "}{line}</div>)}
          {cue.waiting && <small>{t(cue.waiting)}</small>}
        </div>
        <div className={css.owner}>{cue.team ? t(cue.team) : cue.owner ||
          (cue.personPending && cue.personPending!==cue.waiting && <small>{t(cue.personPending)}</small>)}</div>
        <div className={css.gear}>
          {cue.mic && <span><Mic size={14} aria-label={t("cueMic")}/>{cue.mic}</span>}
          {cue.screen && <span className={css.screen}><Monitor size={14} aria-label={t("cueScreen")}/>{t(cue.screen)}</span>}
        </div>
        {cue.note && <div className={css.note}>{t(cue.note).replace("{timer}",cue.lines?.[0] ?? "").replace("{stage}",cue.lines?.[1] ?? "")}</div>}
        <NoticeList rows={cue.notices} />
      </li>)}
    </ol>
    <NoticeList rows={data.ads?.filter(a=>a.phase==="other")} other />
  </section>;
}
