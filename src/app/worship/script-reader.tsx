"use client";

import { authoredLanguage } from "@/lib/content-language";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CircleAlert, Copy, Maximize, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Fallback } from "@/lib/worship-script-ai";
import { isItem, splitScript } from "@/lib/worship-mc";
import css from "./worship.module.css";


export function CopyScript({ text, label, onCopy }: { text: string; label?: string; onCopy?: () => void }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<MessageKey>();

  async function copy() {
    onCopy?.();
    try {
      await navigator.clipboard.writeText(text);
      setStatus("mcCopied");
    } catch {
      setStatus("wwError");
    }
  }

  return <>
    <button type="button" className={label ? css.hostAction : css.icon} title={label ?? t("mcCopy")} aria-label={label ?? t("mcCopy")} onClick={copy}>
      <Copy size={18} aria-hidden />{label}
    </button>
    {status && <small role="status">{t(status)}</small>}
  </>;
}

// Only the board's verified, published text is passed to this reader.
export function ScriptReader({text}:{text:string}) {
  const {t}=useLanguage();
  const dialog=useRef<HTMLDialogElement>(null);
  const ownsFullscreen=useRef(false);
  const [open,setOpen]=useState(false);
  const [large,setLarge]=useState(false);
  useEffect(()=>{
    if (!open) return;
    const root=document.documentElement;
    const previous=root.style.overflow;
    root.style.overflow="hidden";
    const modal=dialog.current;
    function leave() {
      if (!document.fullscreenElement) modal?.close();
    }
    document.addEventListener("fullscreenchange",leave);
    return ()=>{
      root.style.overflow=previous;
      document.removeEventListener("fullscreenchange",leave);
    };
  },[open]);

  function show() {
    const modal=dialog.current;
    if (!modal || modal.open) return;
    setLarge(false);
    setOpen(true);
    modal.showModal();
    modal.scrollTop=0;
    // A modal dialog cannot itself request fullscreen. It stays in the top
    // layer over the fullscreen document, or fills the viewport on iOS.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      ownsFullscreen.current=true;
      void document.documentElement.requestFullscreen().catch(()=>{ownsFullscreen.current=false;});
    }
  }
  return <>
    <button type="button" className={css.generate} onClick={show}>
      <Maximize size={18} aria-hidden/>{t("mcRead")}
    </button>
    <dialog ref={dialog} className={css.reader} data-large={large || undefined} aria-label={t("mcRead")}
      onClose={()=>{
        setOpen(false);
        if (ownsFullscreen.current && document.fullscreenElement===document.documentElement)
          void document.exitFullscreen().catch(()=>{});
        ownsFullscreen.current=false;
      }}>
      <div className={css.readerControls}>
        <button type="button" aria-label={t("uiScriptTextSize")} aria-pressed={large} onClick={()=>setLarge(x=>!x)}>{t(large?"uiScriptNormal":"uiScriptLarge")}</button>
        <button type="button" className={css.readerExit} data-visible="true"
          aria-label={t("mcReaderClose")} onClick={()=>dialog.current?.close()}><X aria-hidden size={24}/></button>
      </div>
      {open && <ScriptText text={text} allowCopy/>}
    </dialog>
  </>;
}

// Numbers restart after the service. Use the original paragraph indices for all jumps.
export function ReviewFlags({text,issues,jump}:{text:string;issues:Fallback[];jump?:(index:number)=>void}) {
  const {t,locale}=useLanguage();
  if (!issues.length) return null;
  const parts=splitScript(text);
  const ordered=jump ? issues : [...issues].sort((a,b)=>a.index-b.index);
  return <aside className={css.reviewFlags} lang={locale}>
    <details open={!jump}>
      <summary>
        <CircleAlert size={17} aria-hidden/>
        {t("mcFallback").replace("{n}",String(ordered.length))}
        <ChevronDown size={16} aria-hidden/>
      </summary>
      {(["start","end"] as const).map(phase=>{
        const offset=phase==="start"?0:parts.start.length+1;
        const rows=ordered.filter(({index})=>parts[phase][index-offset]);
        if (!rows.length) return null;
        return <div key={phase}>
          <strong>{t(phase==="start"?"mcStart":"mcEnd")}</strong>
          {rows.map(({index,reason})=>{
            const block=parts[phase][index-offset];
            const title=index===1 && !isItem(block) ? t("mcGreetingText") : block.split("\n")[0];
            return jump ? <button type="button" key={index} onClick={()=>jump(index)}>
              <span lang={authoredLanguage(title)}>{title}</span><ChevronRight size={16} aria-hidden/>
            </button> : <p key={index}>{title}<small>{t(reason)}</small></p>;
          })}
        </div>;
      })}
    </details>
    {jump && <button type="button" onClick={()=>jump(ordered[0].index)}>{t("mcFirstFlag")}<ArrowDown size={15} aria-hidden/></button>}
  </aside>;
}

function Blocks({blocks,offset,issues,jump}:{blocks:string[];offset:number;issues?:Fallback[];jump:(index:number)=>void}) {
  const {t,locale}=useLanguage();
  return <>{blocks.map((block, i) => {
    const issue=issues?.find(item=>item.index===offset+i);
    const next=issue && issues?.find(item=>item.index>issue.index);
    return <section key={i} data-fallback={issue?.index} tabIndex={issue?-1:undefined}>
      {issue && <small className={css.fallbackLabel} lang={locale}>
        <CircleAlert size={16} aria-hidden/>{t(issue.reason)}
      </small>}
      {block.split("\n").map((line, j) => j === 0 && isItem(block)
        ? <strong key={j} lang={authoredLanguage(line)}>{line}</strong>
        : <p key={j} lang={authoredLanguage(line)} className={/^\[.+\]$/.test(line) ? css.cue : undefined}>{line}</p>)}
      {issue && <button type="button" className={css.reviewNext} lang={locale} onClick={()=>jump(next?.index ?? -1)}>
        {next ? <>{t("mcNextFlag")}<ArrowDown size={15} aria-hidden/></> : <>{t("mcBackToFlags")}<ArrowUp size={15} aria-hidden/></>}
      </button>}
    </section>;
  })}</>;
}

export type ScriptPhase = "start" | "end";

type ScriptView = ScriptPhase | "all";

export function ScriptPhasePicker({ phase, choose, hasEnd = true, chooseAll, counts }: {
  counts?: Record<ScriptPhase,number>;
  phase: ScriptView;
  choose: (phase: ScriptPhase) => void;
  hasEnd?: boolean;
  chooseAll?: () => void;
}) {
  const {t}=useLanguage();
  return <div className={css.scriptPhasePicker} role="group" aria-label={t("wwScriptText")}>
    {(["start","end"] as const).map(value=><button key={value} type="button"
      data-script-phase={value} aria-pressed={phase===value} disabled={value==="end" && !hasEnd}
      onClick={()=>choose(value)}>{t(value==="start"?"mcStart":"mcEnd")}
      {!!counts?.[value] && <span className={css.flagCount} aria-label={t("mcFallback").replace("{n}",String(counts[value]))}>{counts[value]}</span>}
    </button>)}
    {chooseAll && <button type="button" data-script-phase="all" aria-pressed={phase==="all"}
      onClick={chooseAll}>{t("uiScriptBoth")}</button>}
  </div>;
}

export function ScriptText({text,issues,allowCopy=false}:{text:string;issues?:Fallback[];allowCopy?:boolean}) {
  const {t}=useLanguage();
  const sections=useMemo(()=>splitScript(text),[text]);
  const article=useRef<HTMLElement>(null);
  const ordered=useMemo(()=>issues && [...issues].sort((a,b)=>a.index-b.index),[issues]);
  const before=ordered?.filter(issue=>issue.index<sections.start.length).length ?? 0;
  const counts=ordered && {start:before,end:ordered.length-before};
  const [selected,setSelected]=useState<ScriptView>(counts?.end && !before ? "end" : "start");
  function jump(index:number) {
    if (index>=0) setSelected(index<sections.start.length?"start":"end");
    requestAnimationFrame(()=>{
      const node=article.current?.querySelector<HTMLElement>(index<0?"summary":`[data-fallback="${index}"]`);
      const list=node?.closest("details");
      if (index<0 && list) list.open=true;
      node?.focus({preventScroll:true});
      node?.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  const both=sections.start.length>0 && sections.end.length>0;
  const canShowAll=!issues && both;
  const phase=selected==="all" && canShowAll ? "all"
    : sections.end.length && (selected==="end" || !sections.start.length) ? "end" : "start";
  return <article ref={article} className={css.transcript} lang="ko">
    {ordered && <ReviewFlags text={text} issues={ordered} jump={jump}/>}
    {sections.start.length>0 && <ScriptPhasePicker phase={phase} choose={setSelected} counts={counts}
      hasEnd={!!sections.end.length} chooseAll={canShowAll?()=>setSelected("all"):undefined}/>}
    {(["start","end"] as const).map(value=>sections[value].length>0 &&
      <div key={value} className={css.scriptPhaseBody} hidden={phase!=="all" && value!==phase}>
        <div className={css.scriptPhaseHeading}>
          <h2>{t(value==="start"?"mcStart":"mcEnd")}</h2>
          {allowCopy && (issues && both ? <div className={css.reviewCopy}>
            <CopyScript text={sections[value].join("\n\n")} label={t("mcCopySection")}/>
            <CopyScript text={text} label={t("mcCopyAll")}/>
          </div> : <CopyScript text={sections[value].join("\n\n")}/>)}
        </div>
        <Blocks blocks={sections[value]} offset={value==="start"?0:sections.start.length+1} issues={ordered} jump={jump}/>
      </div>)}
  </article>;
}
