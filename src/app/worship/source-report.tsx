"use client";

import { TitleHelp } from "@/components/page-help-button";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { WorshipDiagnostics } from "@/lib/worship-sources";
import css from "./worship.module.css";

export function SourceReport({day,report}:{day:string;report:WorshipDiagnostics}) {
  const {locale,t}=useLanguage();
  const {music,slides}=report;
  const status=(count:number)=>t(count>1 ? "wwDuplicate" : count===1 ? "wwRecognized" : "wwCandidate");
  const shown=(n:number,total?:number)=>total && total>n
    ? <small>{t("wwShown")}: {n} / {total}</small> : null;
  return <div className={css.board} lang={locale} data-worship-diagnostics="">
    <div className={css.source}>
      <a href={"/worship?date="+day}><ArrowLeft size={16} aria-hidden/>{t("wwWeek")}</a>
      <time dateTime={day}>{day}</time>
    </div>
    <div className={css.top}><h1>{t("wwDiagnose")}<TitleHelp /></h1></div>
    <small>{t("wwReadSources")}</small>
    <section className={css.report}>
      <h2>{t("wwFolders")}</h2>
      {!slides ? <p>{t("wwUnavailable")}</p> : !slides.items.length ? <p>{t("wwMissing")}</p> : <>
        {shown(slides.items.length,slides.total)}
        {slides.items.map(({name,files,count,incomplete},i)=><div key={i}>
          <h3><bdi>{name}</bdi><small>{status(slides.matched)}</small></h3>
          {incomplete && <p>{t("wwIncompleteSlides")}</p>}
          {!files ? <p>{t("wwUnavailable")}</p> : !files.length ? <p>{t("wwEmpty")}</p> : <>
            <ul>{files.map((file,j)=><li key={j}>
              <bdi>{file.name}</bdi>
              <small>{file.folder ? t("wwFolder") :
                [file.sermon && t("wwSermonSlides"),file.ads && t("wwAdSlides")].filter(Boolean).join(" · ") || t("wwOther")}</small>
            </li>)}</ul>
            {shown(files.length,count)}
          </>}
        </div>)}
      </>}
    </section>
    <section className={css.report}>
      <h2>{t("wwTabs")}</h2>
      {!music ? <p>{t("wwUnavailable")}</p> : <>
        {!music.matched.length && <p>{t("wwMissing")}</p>}
        <ul>{[music.matched,music.candidates,music.archived].map((names,i)=>names.map((name,j)=>
          <li key={i+"-"+j}><bdi>{name}</bdi>
            <small>{i===2 ? t("wwArchived") : status(i===0 ? music.matched.length : 0)}</small>
          </li>))}</ul>
      </>}
    </section>
  </div>;
}
