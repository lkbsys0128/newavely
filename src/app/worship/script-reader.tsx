"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Maximize, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Fallback } from "@/lib/worship-script-ai";
import { isItem, splitScript } from "@/lib/worship-mc";
import css from "./worship.module.css";


export function CopyScript({ text, onCopy, labelled }: { text: string; labelled?: boolean; onCopy?: () => void }) {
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
    <button type="button" className={labelled ? css.hostAction : css.icon} title={t("mcCopy")} aria-label={t("mcCopy")} onClick={copy}>
      <Copy size={18} aria-hidden />{labelled && t("mcCopy")}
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
      {open && <ScriptText text={text}/>}
    </dialog>
  </>;
}

function Blocks({blocks,offset,issues}:{blocks:string[];offset:number;issues?:Fallback[]}) {
  const {t}=useLanguage();
  return <>{blocks.map((block, i) => {
    const issue=issues?.find(item=>item.index===offset+i);
    return <section key={i} data-fallback={issue?.index} tabIndex={issue?-1:undefined}>
            {issue && <small className={css.fallbackLabel}>{t("mcFallbackLabel")} · {t(issue.reason)}</small>}
            {block.split("\n").map((line, j) => j === 0 && isItem(block)
              ? <strong key={j}>{line}</strong>
              : <p key={j} className={/^\[.+\]$/.test(line) ? css.cue : undefined}>{line}</p>)}
          </section>;})}</>;
}

export function ScriptText({text,issues}:{text:string;issues?:Fallback[]}) {
  const {t}=useLanguage();
  const sections=useMemo(()=>splitScript(text),[text]);
  const [phaseFilter,setPhaseFilter]=useState<"all"|"start"|"end">("all");
  return <article className={css.transcript} lang="ko">
    {!issues && sections.start.length > 0 && sections.end.length > 0 && <div className={css.scriptPhaseTabs} role="group" aria-label={t("wwScriptText")}>
      {(["all","start","end"] as const).map(phase => <button key={phase} type="button" aria-pressed={phaseFilter===phase} onClick={()=>setPhaseFilter(phase)}>{t(phase==="all"?"uiScriptBoth":phase==="start"?"uiScriptPre":"uiScriptPost")}</button>)}
    </div>}
    {(["start","end"] as const).map(phase=>sections[phase].length>0 && (issues || phaseFilter==="all" || phaseFilter===phase) &&
      <div key={phase}>
        <h2>{t(phase==="start"?"mcStart":"mcEnd")}</h2>
        <Blocks blocks={sections[phase]} offset={phase==="start"?0:sections.start.length+1} issues={issues}/>
      </div>)}
  </article>;
}
