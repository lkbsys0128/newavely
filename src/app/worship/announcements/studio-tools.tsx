"use client";

import { useRef, useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Slide } from "./slide-design";
import { frameWidth, initialFrame, layers, typefaces, type Frame, type Layer, type TextBlock } from "./free-layout";
import { coverFrame } from "./layer-cover";
import { miriLink, miriStart } from "./miri-link";
import { PosterPreview } from "./poster-preview";
import { suggestSlideCopy } from "./slide-copy-action";
import css from "./slide-output.module.css";
import ui from "./announcement-ui.module.css";

type Edit = (patch:Partial<Slide>)=>void;
type Tools = { slide:Slide; edit:Edit; layer:Layer; choose:(value:Layer)=>void };
const clamp=(v:number,max:number)=>Math.max(2,Math.min(max,Math.round(v*10)/10));

function shift(slide:Slide, key:Layer, x:number, y:number):Frame {
  return {...slide.frame!, [key]:{...slide.frame![key], x:clamp(x,slide.url ? 75 : 98),y:clamp(y,98)}};
}

export function Handles({slide,edit,layer,choose}:Tools) {
  const ko=useLanguage().locale==="ko";
  const drag=useRef<{id:number; offsetX:number; offsetY:number} | null>(null);
  if (!slide.frame) return null;
  return layers.map(key=>{
    const block=slide.frame![key];
    const label=key==="title" ? ko?"제목 이동":"Move title" : ko?"본문 이동":"Move body";
    return <button key={key} type="button" aria-label={label} title={label}
      className={css.handle} data-active={key===layer}
      style={{left:block.x+"%",top:block.y+"%",width:Math.max(4,frameWidth(block,!!slide.url))+"%"}}
      onPointerDown={e=>{
        if (!e.isPrimary || e.button!==0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const rect=e.currentTarget.parentElement!.getBoundingClientRect();
        drag.current={id:e.pointerId,
          offsetX:100*(e.clientX-rect.left)/rect.width-block.x,
          offsetY:100*(e.clientY-rect.top)/rect.height-block.y};

        choose(key);
      }}
      onPointerMove={e=>{
        const start=drag.current;
        if (!start || start.id!==e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const rect=e.currentTarget.parentElement!.getBoundingClientRect();
        const frame=shift(slide,key,100*(e.clientX-rect.left)/rect.width-start.offsetX,
          100*(e.clientY-rect.top)/rect.height-start.offsetY);
        if (frame[key].x!==block.x || frame[key].y!==block.y) edit({frame});
      }}
      onLostPointerCapture={()=>{drag.current=null;}}
      onClick={()=>choose(key)}
      onKeyDown={e=>{
        if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        const step=e.shiftKey?5:1;
        choose(key);
        edit({frame:shift(slide,key,block.x+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0),
          block.y+(e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0))});
      }}><span>{key==="title" ? ko?"제목":"Title" : ko?"본문":"Body"}</span></button>;
  });
}

export function TypeTools({slide,edit,layer,choose,large}:Tools & {large:boolean}) {
  const {locale,t}=useLanguage();
  const ko=locale==="ko";
  const frame=slide.frame;
  if (!frame) return <div className={css.tool}>
    <p>{ko?"현재는 서식에 맞춰 자동 배치합니다. 자유 배치에서는 제목과 본문을 각각 움직이고 글꼴을 바꿀 수 있어요.":
      "The template positions your text. Switch to free layout to move and style each block."}</p>
    <button className={ui.action} type="button" onClick={()=>edit({frame:initialFrame(slide,large)})}>{ko?"자유 배치 시작":"Start free layout"}</button>
  </div>;
  const block=frame[layer];
  function patch(value:Partial<TextBlock>) {
    edit({frame:{...frame!,[layer]:{...block,...value}}});
  }
  function slider(field:"size"|"width"|"x"|"y",label:string,min:number,max:number) {
    return <label className={css.slider}><span>{label} <b>{block[field]}{field==="size"?" px":"%"}</b></span>
      <input aria-label={label} type="range" min={min} max={max} step={field==="x" || field==="y" ? 0.1 : 1} value={block[field]}
        onChange={e=>patch({[field]:Number(e.target.value)})}/></label>;
  }
  return <div className={css.tool}>
    <div className={css.switcher} role="group" aria-label={ko?"편집 영역":"Text block"}>
      {layers.map(k=><button key={k} type="button" aria-pressed={k===layer} onClick={()=>choose(k)}>
        {k==="title"?ko?"제목":"Title":ko?"본문":"Body"}</button>)}
    </div>
    <small>{ko?"미리보기에서 점선을 끌거나 방향키로 이동하세요. 비운 문구는 표시되지 않아요.":"Drag a dashed box or use arrow keys. Blank blocks are hidden."}</small>
    <div className={css.fields}>
      <label>{ko?"글꼴":"Font"}<select aria-label={ko?"글꼴":"Font"} value={block.face} onChange={e=>patch({face:e.target.value as TextBlock["face"]})}>
        {Object.entries(typefaces).map(([id,name])=><option value={id} key={id}>{name}</option>)}
      </select></label>
      <label>{ko?"글자 색":"Text colour"}<input type="color" value={block.color} onChange={e=>patch({color:e.target.value})}/></label>
      {slider("size",ko?"글자 크기":"Font size",20,210)}
      {slider("width",ko?"최대 너비":"Max width",10,98)}
      {slider("x",ko?"가로 위치":"Horizontal",2,slide.url?75:98)}
      {slider("y",ko?"세로 위치":"Vertical",2,98)}
    </div>
    <label className={css.slider+" "+css.fields}><span>{ko?"배경 밝기 · 이 장 전체":"Slide background brightness"} <b>{frame.light ?? 0}%</b></span>
      <input type="range" min={-90} max={90} value={frame.light ?? 0}
        onChange={e=>edit({frame:{...frame,light:Number(e.target.value)}})}/></label>
    <label className={css.check}><input type="checkbox" checked={block.centered}
      onChange={e=>patch({centered:e.target.checked})}/>{ko?"가운데 정렬":"Centre text"}</label>
    <div className={css.actions}>
      <button type="button" className={ui.textAction} onClick={()=>patch((frame.cover ? coverFrame(frame.cover.scene,!!slide.url) : initialFrame(slide,large))[layer])}>{ko?"이 영역 초기화":"Reset block"}</button>
      <button type="button" className={ui.textAction} onClick={()=>edit({frame:undefined})}>{frame.cover?t("layerRestore"):ko?"서식 자동 배치로 복귀":"Restore template layout"}</button>
    </div>
  </div>;
}

export function MiriTools({slide,edit,upload}:{slide:Slide;edit:Edit;upload:(file:File)=>void}) {
  const ko=useLanguage().locale==="ko";
  const [link,setLink]=useState(slide.miri??"");
  const valid=miriLink(link);
  return <div className={css.tool}>
    <a className={ui.compactAction} href={slide.miri || miriStart} target="_blank" rel="noopener noreferrer">
      {slide.miri ? ko?"연결한 디자인 열기":"Open linked design" : ko?"미리캔버스에서 만들기":"Create in MiriCanvas"}<ExternalLink size={16} aria-hidden/></a>
    <p>{ko?"10 MiB·8,294,400픽셀(4K 수준) 이하의 PNG를 1920 × 1080으로 자동 맞춤해요. 다른 비율은 검은 여백이 생기며 글자·QR은 추가하지 않아요.":
      "PNG files up to 10 MiB and 8,294,400 pixels (4K equivalent) are fitted to 1920 × 1080. Other ratios get black bars. No extra text or QR is added."}</p>
    <label>{ko?"디자인 링크 (선택)":"Design link (optional)"}<input type="url" placeholder="https://www.miricanvas.com/…" value={link} maxLength={2000} onChange={e=>setLink(e.target.value)}/></label>
    {link && !valid && <small role="alert">{ko?"미리캔버스 HTTPS 링크를 입력하세요.":"Enter a MiriCanvas HTTPS link."}</small>}
    <div className={css.actions}>
      <button type="button" className={ui.textAction} disabled={!valid || valid===slide.miri} onClick={()=>edit({miri:valid})}>
        {valid && valid===slide.miri ? ko?"링크 연결됨":"Linked" : ko?"링크 첨부":"Attach link"}</button>
      {slide.miri && <button className={ui.textAction} type="button" onClick={()=>{edit({miri:undefined});setLink("");}}>{ko?"연결 해제":"Unlink"}</button>}
    </div>
    <small>{ko?"링크는 이 기기에 저장하는 작업 파일에 포함됩니다. 공유 권한을 확인하세요.":"Local project files include the link. Check sharing permissions."}</small>
    <label>{ko?"완성 PNG 올리기":"Upload finished PNG"}
      <input type="file" accept="image/png,.png" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)upload(file);}}/></label>
    {slide.finished && <button type="button" className={ui.textAction} onClick={()=>edit({finished:undefined})}>
      {ko?"PNG 제거하고 편집본 복원":"Remove PNG and restore edits"}</button>}
  </div>;
}

const feedback = {
  private: ["명단·개인 정보가 있는 광고는 직접 편집해 주세요.","Edit announcements containing personal details manually."],
  denied: ["이번 주 예배 AI 작성 권한이 필요해요.","This week's worship AI permission is required."],
  limit: ["예배 AI 시간당 사용 한도에 도달했어요.","The hourly worship AI limit has been reached."],
  offline: ["AI에 연결하지 못했어요. 직접 수정하거나 자동 맞춤을 사용해 주세요.","AI is unavailable. Edit the copy or use Auto-fit."],
  facts: ["일정이나 조건을 그대로 유지한 제안을 만들지 못했어요. 원문을 확인해 주세요.","Could not verify the facts. Check the original."],
  changed: ["광고가 바뀌었어요. 최신 광고를 반영해 주세요.","Refresh announcements before trying again."],
};

export function CopyAssist({day,revision,position,confirmed,source,slide,edit,large}:{
  day:string;revision:number;position:number;confirmed:boolean;source:Slide;slide:Slide;edit:Edit;large:boolean;
}) {
  const ko=useLanguage().locale==="ko";
  const [lines,setLines]=useState(3);
  const [loading,setLoading]=useState(false);
  const [result,setResult]=useState<Awaited<ReturnType<typeof suggestSlideCopy>>>();
  const [fits,setFits]=useState(false);
  const [requested,setRequested]=useState<{title:string;body:string}>();
  const changed=!!requested && (requested.title!==slide.title || requested.body!==slide.body);
  const pending=useRef(false);
  async function suggest() {
    if (pending.current || !confirmed) return;
    pending.current=true;
    setLoading(true);setResult(undefined);setFits(false);
    setRequested({title:slide.title,body:slide.body});
    try {setResult(await suggestSlideCopy(day,revision,position,lines));}
    catch {setResult({error:"offline"});}
    finally {setLoading(false);pending.current=false;}
  }
  return <div className={css.assist}>
    <strong><Sparkles size={16} aria-hidden />{ko?"AI 문구 다듬기":"AI copy editor"}</strong>
    {!confirmed ? <small>{ko?"광고 확정 후 사용할 수 있어요. 지금은 직접 편집과 글자 자동 맞춤이 가능합니다.":
      "Available after approval. You can edit and fit text now."}</small> : <>
      <small>{ko?"선택한 확정 광고의 제목과 본문을 OpenAI로 보내 제안을 받습니다. 사회자 대본과 시간당 12회 한도를 공유해요.":
        "Sends this approved title and body to OpenAI. Shares 12 hourly requests with host scripts."}</small>
      <div className={css.actions}>
        <select aria-label={ko?"목표 줄 수":"Target lines"} disabled={loading} value={lines}
          onChange={e=>{setResult(undefined);setLines(Number(e.target.value));}}>
          {[2,3,4].map(n=><option key={n} value={n}>{ko?n+"줄로 정리":n+" lines"}</option>)}
        </select>
        <button type="button" disabled={loading} className={ui.compactAction} onClick={suggest}>
          {loading ? ko?"다듬는 중…":"Writing…" : ko?"AI 제안 받기":"Suggest copy"}</button>
      </div>
      {result && ("error" in result ? <p role="status">{feedback[result.error][ko?0:1]}</p> :
        <div className={css.tool}>
          <div className={css.copyComparison}>
            <section><h4>{ko?"확정 광고 원문":"Approved original"}</h4><p>{source.title}</p><p>{source.body}</p></section>
            <section><h4>{ko?"현재 화면 문구":"Current slide copy"}</h4><p>{slide.title}</p><p>{slide.body}</p></section>
            <section><h4>{ko?"AI 제안 본문":"AI suggested body"}</h4><p>{result.body}</p></section>
          </div>
          {changed && <p className={css.alert} role="alert">{ko?"제안 요청 후 광고 문구를 수정했어요. 최신 문구와 비교한 뒤 현재 본문을 유지하거나 제안으로 바꿔 주세요.":"The slide copy changed since the request. Compare it before keeping or replacing the current body."}</p>}
          <PosterPreview slide={{...slide,body:result.body}} large={large} onFit={setFits}/>
          <small>{fits ? ko?"날짜·장소·신청 조건을 원문과 비교하세요.":"Compare dates, venue and sign-up details." :
            ko?"적용 후 글자 자동 맞춤으로 크기를 조정하세요.":"Use Auto-fit after applying if needed."}</small>
          <div className={css.actions}>
            <button type="button" className={ui.textAction} onClick={()=>setResult(undefined)}>{ko?"현재 문구 유지":"Keep current copy"}</button>
            <button type="button" className={ui.action} disabled={!confirmed} onClick={()=>{edit({body:result.body,review:true});setResult(undefined);}}>
              {changed?(ko?"수정된 본문을 제안으로 교체":"Replace edited body"):(ko?"본문에 적용":"Apply to copy")}</button>
          </div>
        </div>)}
    </>}
  </div>;
}
