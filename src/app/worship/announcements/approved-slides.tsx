"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Layers, RefreshCw, RotateCcw, X, ZoomIn } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { slideAction, type SlideResponse, type SlideInput } from "./slide-action";
import type { Intent } from "./slide-batch";
import css from "./announcement-ui.module.css";
import ui from "./slide-output.module.css";

type Submit=Extract<SlideInput,{action:"submit"}>;
const copyLink=(id:string)=>"https://www.miricanvas.com/v2/ko/design2/"+id;
export function ApprovedSlides({day,revision}:{day:string;revision:number}){
  const {t,locale}=useLanguage();
  const ko=locale==="ko";
  const [board,setBoard]=useState<SlideResponse>();
  const [choices,setChoices]=useState<number[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<SlideResponse["error"]>();
  const [zoom,setZoom]=useState(0);
  const [confirm,setConfirm]=useState<Submit>();
  const lock=useRef(false);
  const preview=useRef<HTMLDialogElement>(null);
  const review=useRef<HTMLDialogElement>(null);
  const stage=board?.stage;
  const active=stage==="active"||stage==="uncertain";
  const original=board?.items?.map(x=>x.templateNumber)??[];
  const dirty=choices.filter((c,i)=>c!==original[i]).length;
  const files=board?.files??[];
  const total=original.length;
  const missing=total-files.length;
  const issue=!choices.length||choices.includes(0)||choices.length!==new Set(choices).size||board?.items?.some(i=>i.flagged);
  const disabled=busy||active||!!issue||!!error;
  const refresh=useCallback(async (tick=false)=>{
    if(lock.current)return;
    lock.current=true;
    try{
      if(tick){
        const next=await slideAction({date:day,revision,action:"tick"});
        if(next.stage===stage&&next.id===board?.id&&!next.error){setError(undefined);return;}
      }
      const data=await slideAction({date:day,revision,action:"board"});
      if(data.error||!data.items){
        setError(data.error??"failed");
        if(data.error==="changed"||data.error==="denied"){setBoard(undefined);setChoices([]);}
        return;
      }
      setBoard(data);setChoices(data.items.map(i=>i.templateNumber));setError(undefined);
    }catch{setError("failed");}finally{lock.current=false;}
  },[day,revision,stage,board]);
  useEffect(()=>{
    if(board)return;
    const id=window.setTimeout(()=>void refresh(),0);
    return ()=>window.clearTimeout(id);
  },[refresh,board]);
  useEffect(()=>{
    if(!active)return;
    const poll=()=>{if(!document.hidden)void refresh(true);};
    const id=window.setInterval(poll,30000);
    document.addEventListener("visibilitychange",poll);
    return ()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",poll);};
  },[active,refresh]);
  async function run(input:Submit){
    if(lock.current||disabled)return;
    lock.current=true;setBusy(true);
    try{
      const data=await slideAction(input);
      if(data.error||!data.id){setError(data.error??"failed");return;}
    }catch{setError("failed");return;}
    finally{lock.current=false;setBusy(false);}
    await refresh();
  }
  function submit(intent:Intent,single?:number){
    const req:Submit={date:day,revision,action:"submit",parent:board?.id??null,choices,intent,single};
    if(intent==="render"){setConfirm(req);review.current?.showModal();}
    else void run(req);
  }
  async function download(single?:number){
    if(!board?.id||lock.current)return;
    lock.current=true;setBusy(true);setError(undefined);
    try{
      const res=await slideAction({date:day,revision,action:"files",parent:board.id,single});
      if(!res.urls){
        setError(res.error??"failed");
        if(res.error==="denied"||res.error==="changed"){setBoard(undefined);setChoices([]);}
        return;
      }
      const list=single?files.filter(f=>f.n===single):files;
      await (await import("./slide-files")).downloadSlides(day,list,res.urls,single);
    }catch{setError("failed");}finally{lock.current=false;setBusy(false);}
  }
  const progress=error==="limit"?(ko?"24시간 제작 한도에 도달했습니다.":"Daily request limit reached."):
    error?t(error==="changed"?"slideChanged":error==="denied"?"slideDenied":error==="review"?"slideReview":"slideFail"):
    !board||busy?t("slideBusy"):
    stage==="uncertain"?(ko?"발송 확인 중입니다. 중복 요청을 막기 위해 재전송을 보류합니다.":"Delivery is uncertain. Resending is paused."):
    active?t("slideWait"):issue?t("slideReview"):
    dirty?(ko?"변경한 서식은 제작 후 미리보기에 반영됩니다.":"Previews reflect saved files until the new render completes."):
    stage==="stored"?t("slideStored"):
    stage==="failed"||stage==="expired"?(ko?"미완료 광고만 다시 제작할 수 있습니다.":"Retry only the unfinished slides."):"";
  const copies=Array.from(new Set(files.map(f=>f.copy)));
  const big=board?.proofs?.[zoom];
  return <section id="approved-slides" className={ui.panel} aria-labelledby="slides-heading">
    <header className={ui.head}>
      <h2 id="slides-heading">{t("slideHead")} <small>Preview · v{revision}</small></h2>
      <button className={css.textAction} disabled={busy} onClick={()=>void refresh()}><RefreshCw size={15}/>{t("slideRefresh")}</button>
    </header>
    <div className={ui.actions}>
      <span role="status" aria-live="polite">{progress} {total>0&&<b>{files.length} / {total}</b>}</span>
      {stage==="stored"&&missing===0&&<button className={css.action} disabled={busy} onClick={()=>void download()}>
        <Download size={16}/>{t("slideZip")}</button>}
      {copies.length===1&&<a className={css.textAction} href={copyLink(copies[0])} target="_blank" rel="noreferrer">{t("slideCopy")}<ExternalLink size={14}/></a>}
    </div>
    {stage==="empty"&&<p>{t("slideInfo")}</p>}
    {board&&!active&&<div className={ui.actions}>
      {stage==="empty"?<button className={css.action} disabled={disabled} onClick={()=>submit("start")}><Layers size={16}/>{t("slideStart")} · {total}</button>:
        dirty>0?<button className={css.textAction} disabled={disabled} className={css.action} onClick={()=>submit("change")}><Layers size={16}/>{ko?"변경한 광고만 제작":"Render changes"} · {dirty}</button>:
        missing>0?<button className={css.action} disabled={disabled} onClick={()=>submit("retry")}><RotateCcw size={16}/>{ko?"미완료 광고만 재시도":"Retry missing"} · {missing}</button>:null}
      {dirty>0&&<button className={css.textAction} disabled={busy} onClick={()=>setChoices(original)}>{ko?"서식 변경 취소":"Reset templates"}</button>}
    </div>}
    <ol className={ui.grid}>
      {board?.items?.map((item,i)=>{
        const n=item.number, f=files.find(x=>x.n===n), proof=board.proofs?.[n];
        const pending=active&&board.working?.includes(n);
        return <li key={n}>
          {proof?<button type="button" className={ui.thumb} aria-label={(ko?"확대 · ":"Preview · ")+item.label}
            onClick={()=>{setZoom(n);preview.current?.showModal();}}>
            <Image unoptimized width={480} height={270} src={"data:image/png;base64,"+proof} alt={item.label}/><ZoomIn size={17}/>
          </button>:<div className={ui.noImage}>{pending?t("slideWait"):f?(ko?"PNG 미리보기 준비 중":"Preview pending"):
            stage==="empty"?t("slideTemplate")+" "+(choices[i]||"–"):(ko?"미완료":"Incomplete")}</div>}
          <div className={ui.name}><span>{String(n).padStart(2,"0")}</span><strong>{item.label}</strong>
            {item.flagged&&<small>{t("slideCheck")}</small>}</div>
          <select disabled={busy||active} aria-label={item.label+" · "+t("slideTemplate")} value={choices[i]??0}
            onChange={e=>{const c=Number(e.target.value);setChoices(prev=>prev.map((v,k)=>k===i?c:v));}}>
            <option value={0}>{t("slidePick")}</option>
            {Object.entries(board.templates??{}).map(([k,label])=><option key={k} value={k}>{k} · {label}</option>)}
          </select>
          {f&&<div className={ui.row}>
            <button className={css.textAction} aria-label={item.label+" PNG"} disabled={busy} onClick={()=>void download(n)}><Download size={15}/>PNG</button>
            {copies.length>1&&<a className={css.iconAction} href={copyLink(f.copy)} target="_blank" rel="noreferrer" aria-label={item.label+" "+t("slideCopy")}><ExternalLink size={16}/></a>}
            <button className={css.textAction} disabled={disabled||!!dirty} onClick={()=>submit("render",n)}><RotateCcw size={14}/>{ko?"다시 제작":"Remake"}</button>
          </div>}
        </li>;
      })}
    </ol>
    {board&&<p>{ko?"서식을 바꾸면 선택한 광고만 새 사본에서 제작합니다. PNG와 ZIP은 예배 순서로 정리됩니다.":"Changed slides use a fresh copy. Files follow the service order."}</p>}
    <dialog ref={preview} className={ui.lightbox} aria-label={t("slideHead")}>
      <div className={ui.head}><strong>{zoom}. {board?.items?.[zoom-1]?.label}</strong>
        <button className={css.iconAction} aria-label={ko?"닫기":"Close"} onClick={()=>preview.current?.close()}><X size={20}/></button></div>
      {big&&<Image src={"data:image/png;base64,"+big} unoptimized width={480} height={270} alt={board?.items?.[zoom-1]?.label??""}/>}
    </dialog>
    <dialog ref={review} className={ui.ask} aria-label={t("slideStart")}>
      <strong>{board?.items?.[(confirm?.single??1)-1]?.label}</strong>
      <p>{ko?"이 광고 하나만 같은 서식으로 다시 제작할까요? 기존 파일은 보존됩니다.":"Render this slide again with the same template? The old file will be preserved."}</p>
      <div className={ui.actions}><button className={css.textAction} onClick={()=>review.current?.close()}>{ko?"취소":"Cancel"}</button>
        <button className={css.action} disabled={disabled} onClick={()=>{review.current?.close();if(confirm)void run(confirm);}}>{ko?"한 장 다시 제작":"Render one slide"}</button></div>
    </dialog>
  </section>;
}
