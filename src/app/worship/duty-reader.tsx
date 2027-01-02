"use client";

import { PageShare } from "@/components/prayer-share";

import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import { labels, stateLabels } from "@/lib/weekly-worship";
import { worshipHref, worshipTaskView } from "@/lib/worship-workspaces";
import type { DutyView } from "@/lib/worship-duties";
import { CopyScript, ScriptReader, ScriptText } from "./script-reader";
import { WorshipMusicEditor } from "./worship-music-editor";
import css from "./worship.module.css";
import styles from "./duties.module.css";

export function DutyReader({ initial: entry, preview, tips }: { initial: DutyView; tips?: React.ReactNode; preview?: boolean }) {
  const { locale,t } = useLanguage();
  const { task, day } = entry;
  const router = useRouter();
  useEffect(() => {
    if (preview) return;
    const resume = () => { if (!document.hidden && navigator.onLine) router.refresh(); };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [preview, router]);
  const href = (date:string) => worshipHref(worshipTaskView(task),date,preview ? {view:"host"} : undefined);
  return <div className={css.board} lang={locale} data-help-mode="duty">
    <header data-help-row className={styles.reader}>
      {!preview && <Link href={worshipHref({},entry.assigned.includes(day) ? day : entry.assigned[0])} prefetch={false}>{t("wwBackToBoard")}</Link>}
      <small>{preview && t("wwDemo")+" · "}{t("wwReadOnly")} · {day}</small>
      <h1>{t(task==="script"?"wwScriptText":labels[task][0])}<TitleHelp /></h1>
      {entry.assigned.filter(d=>d!==day).map(d=><Link href={href(d)} prefetch={false} key={d}>{t("dutyAssigned")} · {d}</Link>)}
      {entry.task==="script" && <details className={styles.upcoming}>
        <summary>{t("dutyPast")} · {entry.history.length}</summary>
        {entry.history.length===0 && <p>{t("dutyNone")}</p>}
        {entry.history.map(d=><Link key={d} href={href(d)} prefetch={false} aria-current={d===day?"page":undefined}>{d}</Link>)}
      </details>}
    </header>
    {entry.task==="script" ? <section className={css.hostPage}>
      {tips}
      {entry.published ? <div className={css.finalReader}>
        <div className={css.hostToolbar}><span>{t("mcLive")}</span>
          {preview ? <CopyScript text={entry.published}/> : <PageShare title={t("wwScriptText")} description={t("shareInternal")} text={entry.published} buildLink={origin=>new URL(href(day),origin).href} />}<ScriptReader text={entry.published}/></div>
        <ScriptText text={entry.published}/>
      </div> : <p>{t("mcNoScript")}</p>}
    </section> : <section className={styles.reader}>
      <h2>{t("wwStatus")} · {t(stateLabels[entry.state])}</h2>
      {entry.note && <><strong>{t("wwNote")}</strong><p>{entry.note}</p></>}
      {entry.music && <WorshipMusicEditor key={day+":"+entry.music.version} initial={entry.music} onChange={()=>{}} onSaved={()=>{}}/>}
      {entry.approved?.map((row,i)=><article key={i}><strong>{row.title}</strong><p>{row.body}</p></article>)}
      {entry.task==="bulletin" && <Link prefetch={false} href="/bulletin">{t("bulletin")}</Link>}
    </section>}
  </div>;
}
