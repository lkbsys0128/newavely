"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { studioPlan, options, type Plan } from "./design-ideas";
import { IdeaTile } from "./design-chooser";
import { weeklyDesign } from "./weekly-design";
import type { Slide } from "./slide-design";
import css from "./design-chooser.module.css";

type Props={slides:Slide[]; original:Slide[]; large:boolean; plans:Record<number,Plan>;
  apply:(index:number,slide:Slide)=>void};

export function WeeklyBoard({slides,original,large,plans,apply}:Props){
  const ko=useLanguage().locale==="ko";
  const dialog=useRef<HTMLDialogElement>(null);
  const [session,setSession]=useState<{source:Slide[];rows:ReturnType<typeof weeklyDesign>}>();
  const [selected,select]=useState<number>();
  const rows=session?.rows;
  const pick=selected===undefined?undefined:rows?.[selected];
  const stale=slides!==session?.source;
  function open(){
    select(undefined);
    const inputs=slides.map((slide,i)=>{
      const theme=original[i].theme;
      return {seed:{...slide,theme},plan:plans[i]??studioPlan(theme)};
    });
    setSession({source:slides,rows:weeklyDesign(inputs)});
    dialog.current?.showModal();
    if(dialog.current)dialog.current.scrollTop=0;
  }
  return <div className={css.chooser}>
    <div className={css.row}>
      <button type="button" onClick={open} aria-haspopup="dialog">{ko?"한 주 추천 보기":"Review weekly picks"}</button>
      <small>{ko?"추가 AI 호출 없이 이번 주 시안을 조합해요.":"Uses existing suggestions without another AI request."}</small>
    </div>
    <dialog className={css.board} ref={dialog} aria-label={ko?"한 주 추천":"Weekly picks"}
      onClose={()=>setSession(undefined)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <div className={css.sheet}>
        <div className={css.row}>
          <strong>{ko?"한 주 추천":"Weekly picks"} · {slides.length}</strong>
          <button type="button" onClick={()=>dialog.current?.close()}>{ko?"닫기":"Close"}</button>
        </div>
        <small>{ko?"이번 편집에서 받은 AI 제안과 기본 시안을 섞었어요. 한 장을 선택하면 해당 광고의 사진과 배치만 바꿀 수 있어요.":"Combines this session’s AI suggestions with studio defaults. Select one announcement to replace its image and layout."}</small>
        <div className={css.grid}>{rows?.map(({seed,plan,designs},i)=>
          <div key={i} className={css.item}>
            <strong>{i+1} · {seed.phase==="start"?(ko?"시작":"Opening"):(ko?"예배 후":"Closing")} · {seed.title}</strong>
            {slides[i].finished?<small>{ko?"완성 PNG 유지":"Keeping finished PNG"}</small>:
              <IdeaTile slide={designs[options.indexOf(plan.pick)]} letter={plan.pick} recommended
                active={selected===i} large={large} onSelect={()=>select(i)}/>}
          </div>)}</div>
        <div className={css.row+" "+css.apply}>
          <small aria-live="polite">{stale?(ko?"광고가 바뀌었어요. 다시 열어 주세요.":"Slides changed. Reopen this view."):
            pick?.seed.title??(ko?"원하는 한 장을 선택하세요.":"Choose a slide.")}</small>
          <button type="button" disabled={!pick||stale} onClick={()=>{
            if(!pick||stale||selected===undefined||slides[selected].finished)return;
            dialog.current?.close();
            apply(selected,pick.designs[options.indexOf(pick.plan.pick)]);
          }}>{ko?"이 광고에만 적용":"Apply to this slide"}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
