"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Layers, RefreshCw, RotateCcw, X, ZoomIn } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { slideAction, type SlideResponse, type SlideInput } from "./slide-action";
import { SlideReview } from "./slide-review";
import { nextDesign } from "./design-match";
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
  const picker=useRef<HTMLDialogElement>(null);
  const [picking,pick]=useState(0);
  const [manual,setManual]=useState(false);
  const [catalog,setCatalog]=useState<SlideResponse>();
  const [loading,setLoading]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const current=board?.items?.[picking];
  const recommended=nextDesign(catalog?.ranked?.[picking]??[],choices,current?.templateNumber??0);
  const stage=board?.stage;
  const active=stage==="active"||stage==="uncertain";
  const original=board?.items?.map(x=>x.templateNumber)??[];
  const dirty=choices.filter((c,i)=>c!==original[i]).length;
  const files=board?.files??[];
  const archive=board?.archived===true;
  const total=original.length;
  const missing=total-files.length;
  const issue=!choices.length||choices.includes(0)||choices.length!==new Set(choices).size||board?.items?.some(i=>i.flagged);
  const disabled=busy||loading||active||!!issue||!!error;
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
      setCatalog(undefined);setBoard(data);setChoices(data.items.map(i=>i.templateNumber));setError(undefined);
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
  async function browse(index:number,all:boolean){
    if(!board||lock.current||loading)return;
    pick(index);setManual(all);setUnavailable(false);
    picker.current?.showModal();picker.current?.scrollTo(0,0);
    if(catalog)return;
    setLoading(true);lock.current=true;
    try{
      const result=await slideAction({date:day,revision,action:"catalog",parent:board.id??null});
      if(result.error==="denied"||result.error==="changed"){
        picker.current?.close();setBoard(undefined);setChoices([]);setError(result.error);return;
      }
      if(!result.thumbs||!result.ranked)setUnavailable(true);
      else setCatalog(result);
    }catch{setUnavailable(true);}finally{lock.current=false;setLoading(false);}
  }
  function choose(page:number){
    if(!board?.templates?.[page]||choices.some((v,i)=>i!==picking&&v===page))return;
    setChoices(prev=>prev.map((v,i)=>i===picking?page:v));
    picker.current?.close();
  }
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
    if(intent==="render"||(intent==="start"&&single!==undefined)){setConfirm(req);review.current?.showModal();}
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
      await (await import("./slide-files")).downloadSlides(day,list,res.urls,single,res.archived===true);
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
  const tone={festive:ko?"활기찬":"Festive",warm:ko?"따뜻한":"Warm",formal:ko?"정돈된":"Formal",quiet:ko?"차분한":"Quiet"};
  const pages=Object.keys(board?.templates??{}).map(Number);
  const candidate=manual?pages:recommended?[recommended.page]:[];
  return <section id="approved-slides" data-pwa-managed data-pwa-blocked={busy || dirty > 0} className={ui.panel} aria-labelledby="slides-heading">
    <header className={ui.head}>
      <h2 id="slides-heading">{t("slideHead")} <small>{process.env.NEXT_PUBLIC_VERCEL_ENV === "production" ? "" : "Preview · "}v{revision}</small></h2>
      <button className={css.textAction} disabled={busy} onClick={()=>void refresh()}><RefreshCw size={15}/>{t("slideRefresh")}</button>
    </header>
    <div className={ui.actions}>
      <span role="status" aria-live="polite">{progress} {total>0&&<b>{files.length} / {total}</b>}</span>
      {stage==="stored"&&missing===0&&<button className={css.action} disabled={busy} onClick={()=>void download()}>
        <Download size={16}/>{t("slideZip")}</button>}
      {copies.length===1&&<a className={css.textAction} href={copyLink(copies[0])} target="_blank" rel="noreferrer">{t("slideCopy")}<ExternalLink size={14}/></a>}
    </div>
    {stage==="empty"&&<p>{t("slideInfo")}</p>}
    {archive&&<p>{ko?"보관된 확정본입니다. PNG를 내려받거나 이전 디자인과 비교할 수 있습니다.":"Archived slides. Download the PNGs or compare previous versions."}</p>}
    {board&&!active&&!archive&&<div className={dirty?ui.pending:ui.actions}>
      {stage==="empty"?<button className={css.action} disabled={disabled} onClick={()=>submit("start")}><Layers size={16}/>{t("slideStart")} · {total}</button>:
        dirty>0?<button disabled={disabled} className={css.action} onClick={()=>submit("change")}><Layers size={16}/>{ko?"변경한 광고만 제작":"Render changes"} · {dirty}</button>:
        missing>0?<button className={css.action} disabled={disabled} onClick={()=>submit("retry")}><RotateCcw size={16}/>{ko?"미완료 광고만 재시도":"Retry missing"} · {missing}</button>:null}
      {dirty>0&&<button className={css.textAction} disabled={busy} onClick={()=>setChoices(original)}>{ko?"서식 변경 취소":"Reset templates"}</button>}
    </div>}
    {board?.restored&&<p role="status">{ko?`${board.restored}번째 광고를 이전 PNG로 복원했습니다.`:`Slide ${board.restored} restored from history.`}</p>}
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
          {archive?<small>{ko?"서식":"Template"} {item.templateNumber}</small>:<>
          <select disabled={busy||active} aria-label={item.label+" · "+t("slideTemplate")} value={choices[i]??0}
            onChange={e=>{const c=Number(e.target.value);setChoices(prev=>prev.map((v,k)=>k===i?c:v));}}>
            <option value={0}>{t("slidePick")}</option>
            {Object.entries(board.templates??{}).map(([k,label])=><option key={k} value={k}>{k} · {label}</option>)}
          </select>
          <div className={ui.switches}>
            <button type="button" disabled={busy||loading||active||item.flagged||!!error} onClick={()=>void browse(i,false)}>{ko?"다른 디자인으로 제작":"Try another design"}</button>
            <button type="button" disabled={busy||loading||active||item.flagged||!!error} onClick={()=>void browse(i,true)}>{ko?"직접 선택":"Browse"}</button>
          </div>
          </>}
          {choices[i]!==item.templateNumber&&<small className={ui.changed}>{ko?"변경 예정":"Pending"} · {item.templateNumber||"–"} → {choices[i]||"–"}</small>}
          {stage==="empty"&&board.previewInitialSingle&&!archive&&<div className={ui.row}>
            <button type="button" className={css.textAction} disabled={disabled} onClick={()=>submit("start",n)}>{ko?"이 광고만 시험 제작":"Test this slide"}</button>
          </div>}
          {f&&<div className={ui.row}>
            <button className={css.textAction} aria-label={item.label+" PNG"} disabled={busy} onClick={()=>void download(n)}><Download size={15}/>PNG</button>
            {copies.length>1&&<a className={css.iconAction} href={copyLink(f.copy)} target="_blank" rel="noreferrer" aria-label={item.label+" "+t("slideCopy")}><ExternalLink size={16}/></a>}
            {!archive&&<button className={css.textAction} disabled={disabled||!!dirty} onClick={()=>submit("render",n)}><RotateCcw size={14}/>{ko?"다시 제작":"Remake"}</button>}
          </div>}
          {f&&board.id&&stage==="stored"&&<SlideReview key={board.id+"-"+n} day={day} revision={revision}
            archive={archive} parent={board.id} ko={ko} n={n} label={item.label} page={item.templateNumber} proof={proof}
            symbols={item.symbols??""} disabled={disabled||!!dirty} refresh={refresh}/>}
        </li>;
      })}
    </ol>
    {board&&!archive&&<p>{ko?"서식을 바꾸면 선택한 광고만 새 사본에서 제작합니다. PNG와 ZIP은 예배 순서로 정리됩니다.":"Changed slides use a fresh copy. Files follow the service order."}</p>}
    <dialog ref={picker} className={manual?ui.catalog:ui.suggestion} aria-labelledby="template-heading">
      <div className={ui.head}>
        <strong id="template-heading">{current?.label} · {manual?(ko?"직접 선택":"Choose a design"):(ko?"다른 디자인 추천":"Suggested design")}</strong>
        <button className={css.iconAction} aria-label={ko?"닫기":"Close"} onClick={()=>picker.current?.close()}><X size={20}/></button>
      </div>
      {loading?<p role="status">{ko?"서식을 불러오는 중입니다.":"Loading templates…"}</p>:unavailable?
        <p role="alert">{ko?"미리보기를 불러오지 못했습니다. 닫고 번호 목록에서 선택할 수 있습니다.":"Close this dialog and use the numbered list instead."}</p>:
        catalog&&<>
          {!manual&&(recommended?<p>
            {ko?`광고 제목과 본문에 맞춰 ${tone[recommended.tone]} 분위기와 본문 ${recommended.length}자 분량을 고려했어요.`:
              `${tone[recommended.tone]} theme · ${recommended.length} characters. Matched to the title and copy.`}
            {" "}{recommended.seen?(ko?"이번 확정본에 사용한 적이 있어요.":"Used on this revision."):(ko?"이번 확정본의 최근 8건에서 이 광고에 쓰지 않은 배경이에요.":"Unused for this slide in the last eight renders of this revision.")}
          </p>:<p>{ko?"문구와 분위기에 맞는 다른 배경이 없어요. 현재 서식을 유지하거나 직접 선택해 주세요.":"No suitable alternative. Keep the current design or browse templates."}</p>)}
          {manual&&<p>{ko?"원본 서식 예시입니다. 이전 문구와 QR은 제작에 사용하지 않습니다.":"Examples only. Old copy and QR codes are excluded."}</p>}
          <div className={ui.options}>
            {candidate.map(page=>{
              const selected=choices[picking]===page,occupied=choices.includes(page)&&!selected;
              const img=catalog.thumbs?.[page];
              return <button type="button" key={page} aria-pressed={selected} disabled={occupied||selected} onClick={()=>choose(page)}>
                {img&&<Image src={"data:image/jpeg;base64,"+img} alt="" width={288} height={162} unoptimized/>}
                <span>{page} · {board?.templates?.[page]} {selected?(ko?"· 현재 선택":"· Selected"):occupied?(ko?"· 사용 중":"· In use"):""}</span>
                {!manual&&<b>{ko?"이 디자인 선택":"Use this design"}</b>}
              </button>;
            })}
          </div>
          <div className={ui.footer}>
            <small>{ko?"선택 후 제작 버튼을 눌러야 반영됩니다.":"Select first, then submit to render."}</small>
            {!manual&&<button type="button" className={css.textAction} onClick={()=>setManual(true)}>{ko?"직접 선택":"Browse all"}</button>}
          </div>
        </>}
    </dialog>
    <dialog ref={preview} className={ui.lightbox} aria-label={t("slideHead")}>
      <div className={ui.head}><strong>{zoom}. {board?.items?.[zoom-1]?.label}</strong>
        <button className={css.iconAction} aria-label={ko?"닫기":"Close"} onClick={()=>preview.current?.close()}><X size={20}/></button></div>
      {big&&<Image src={"data:image/png;base64,"+big} unoptimized width={480} height={270} alt={board?.items?.[zoom-1]?.label??""}/>}
    </dialog>
    <dialog ref={review} className={ui.ask} aria-label={t("slideStart")}>
      <strong>{board?.items?.[(confirm?.single??1)-1]?.label}</strong>
      <p>{confirm?.intent==="start"?(ko?"Preview에서 이 확정 광고 한 장만 새 사본으로 제작합니다. 다른 광고는 아직 제작하지 않습니다.":"Test only this approved slide in a new Preview copy. No other slides will be rendered."):
        (ko?"같은 배경과 확정 문구로 이 광고 한 장의 줄바꿈과 배치를 다시 검토해 제작합니다. 기존 파일은 보존됩니다.":"Render this slide again with the same template? The old file will be preserved.")}</p>
      <div className={ui.actions}><button className={css.textAction} onClick={()=>review.current?.close()}>{ko?"취소":"Cancel"}</button>
        <button className={css.action} disabled={disabled} onClick={()=>{review.current?.close();if(confirm)void run(confirm);}}>{confirm?.intent==="start"?(ko?"한 장 시험 제작":"Test one slide"):(ko?"한 장 다시 제작":"Render one slide")}</button></div>
    </dialog>
  </section>;
}
