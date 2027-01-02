"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useLanguage } from "@/components/language-provider";
import { requestDesign } from "./design-action";
import { designSet, studioPlan, moods, options, type Mood, type Plan } from "./design-ideas";
import { render } from "./studio-render";
import type { Slide, Theme } from "./slide-design";
import css from "./design-chooser.module.css";

export function IdeaTile({slide,large=false,recommended,letter,onSelect,active=false,caption}:{
  slide:Slide; large?:boolean; recommended:boolean;letter:string;onSelect:()=>void;active?:boolean;caption?:string;
}) {
  const ko=useLanguage().locale==="ko";
  const canvas=useRef<HTMLCanvasElement>(null);
  const code=useRef<HTMLDivElement>(null);
  const [result,setResult]=useState<{slide:Slide;large:boolean;status:string}>();
  const status=result?.slide===slide && result.large===large ? result.status : "wait";
  useEffect(()=>{
    const c=canvas.current;
    if (!c) return;
    let cancelled=false;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting)) return;
      observer.disconnect();
      const target=document.createElement("canvas");
      target.width=960;target.height=540;
      render(target,slide,large,code.current?.querySelector("svg"),false,"light").then(ok=>{
        if(cancelled) return;
        if (ok) c.getContext("2d")?.drawImage(target,0,0);
        setResult({slide,large,status:ok?"ok":"size"});
      }).catch(()=>{if(!cancelled)setResult({slide,large,status:"error"});});
    },{rootMargin:"240px"});
    observer.observe(c);
    return ()=>{cancelled=true;observer.disconnect();};
  },[slide,large]);
  const title=caption ?? (ko ? ["사진 표지","그래픽","매거진"] : ["Photo","Graphic","Editorial"])["ABC".indexOf(letter)];
  return <div className={css.tile}>
    {slide.url && <div hidden ref={code}><QRCodeSVG value={slide.url} size={320} level="M" marginSize={4}/></div>}
    <button type="button" aria-pressed={active} disabled={status!=="ok"} onClick={onSelect}
      aria-label={letter+" · "+title+" · "+slide.title+(recommended?(ko?" 추천":" Recommended"):"")}>
      <canvas ref={canvas} width={960} height={540} aria-hidden="true" style={{visibility:status==="ok"?"visible":"hidden"}}/>
      <span><strong>{letter}　{title}</strong>
        {status==="ok" ? (active ? (ko?"선택됨":"Selected") : recommended ? (ko?"추천":"Pick") : (ko?"선택":"Select")) :
          status==="wait" ? (ko?"준비 중":"Loading") : status==="size" ? (ko?"문구를 줄여 주세요":"Shorten copy") : (ko?"불러오기 실패":"Unavailable")}</span>
    </button>
  </div>;
}

type Props={slide:Slide; theme:Theme; day:string; revision:number; index:number; large:boolean; live:boolean;
  edit:(value:Partial<Slide>)=>void;initial?:Plan; remember:(plan:Plan)=>void};

export function DesignChooser({slide,theme,day,revision,index,large,live,edit,initial,remember}:Props) {
  const ko=useLanguage().locale==="ko";
  const [mood,setMood]=useState<Mood>("auto");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{plan:Plan;note:string}>();
  const [error,setError]=useState("");
  const [choice,setChoice]=useState<number>();
  const board=useRef<HTMLDialogElement>(null);
  const running=useRef(false);
  const [variants,setVariants]=useState<Slide[]>([]);
  async function generate(ai:boolean) {
    if (running.current) return;
    running.current=true;
    setBusy(true);setError("");setChoice(undefined);
    try {
      let plan=initial && mood==="auto"?initial:studioPlan(theme,mood);
      let note=ko?"스튜디오 기본 제안":"Studio suggestions";
      if (ai) {
        const response=await requestDesign(day,revision,index,mood);
        if ("error" in response) {
          const text={
            changed:ko?"광고가 변경됐어요. 최신 광고를 먼저 불러오세요.":"Refresh the announcements first.",
            denied:ko?"AI 사용 권한을 확인해 주세요.":"Check AI permissions.",
            offline:ko?"AI를 사용할 수 없어요. 기본 시안을 이용해 주세요.":"AI unavailable. Try studio suggestions.",
            limit:ko?"AI 요청 한도에 도달했어요. 기본 시안을 이용해 주세요.":"AI limit reached. Try studio suggestions.",
          };
          setError(text[response.error]);return;
        }
        plan=response.plan;
        note=ko?"AI 디자인 제안":"AI design suggestions";
      }
      if(!board.current) return;
      if(ai)remember(plan);
      setResult({plan,note});
      setVariants(designSet(slide,theme,plan));
      board.current.showModal();
    } catch {setError(ko?"연결을 확인하고 다시 시도해 주세요.":"Check your connection and retry.");}
    finally {running.current=false;setBusy(false);}
  }
  const selected=choice===undefined?undefined:variants[choice];
  return <div className={css.chooser}>
    <label>{ko?"시안 분위기":"Design direction"}
      <select value={mood} disabled={busy} onChange={e=>setMood(e.target.value as Mood)}>
        {moods.map((value,i)=><option value={value} key={value}>
          {(ko?["광고에 맞게","밝고 따뜻하게","차분하게","강렬하게"]:["Match announcement","Warm","Quiet","Bold"])[i]}
        </option>)}
      </select>
    </label>
    {live && <small>{ko?"AI에는 광고 유형·분량·일정과 신청 여부·분위기만 전달해요. 원문과 사진은 보내지 않아요.":"AI gets design cues only. Copy and photos stay private."}</small>}
    <div className={css.row}>
      {live && <button type="button" disabled={busy} onClick={()=>generate(true)}>{ko?"AI 시안 3개 만들기":"Generate 3 AI designs"}</button>}
      <button type="button" disabled={busy} onClick={()=>generate(false)}>{ko?"기본 시안 3개 비교":"Compare 3 studio designs"}</button>
    </div>
    {!live&&<small>{ko?"확정 광고를 팀 스튜디오에서 열면 AI 제안도 받을 수 있어요.":"AI suggestions are available for approved announcements in the team studio."}</small>}
    <div role="status">{busy?(ko?"디자인을 준비하고 있어요…":"Preparing designs…"):error}</div>
    <dialog className={css.board} ref={board} aria-label={ko?"시안 비교":"Compare designs"}
      onClick={e=>{if(e.target===e.currentTarget)board.current?.close();}}>
      <div className={css.sheet}>
        <div className={css.row}><strong>{result?.note} · {slide.title}</strong>
          <button type="button" onClick={()=>board.current?.close()}>{ko?"닫기":"Close"}</button></div>
        <div className={css.grid}>{variants.map((s,i)=><IdeaTile key={i} slide={s} letter={options[i]} large={large}
          active={i===choice} recommended={options[i]===result?.plan.pick} onSelect={()=>setChoice(i)}/>)}</div>
        <div className={css.row}>
          <small>{ko?"적용하면 현재 사진과 배치가 교체돼요. 문구와 링크는 유지돼요.":"Replaces photo and layout. Keeps your copy and link."}</small>
          <button type="button" disabled={!selected} onClick={()=>{
            if(!selected)return;
            board.current?.close();
            const {frame,theme,artId,composition}=selected;
            edit({frame,theme,artId,composition,photo:undefined,review:true});
          }}>{ko?"선택한 시안 적용":"Apply design"}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
