"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { studioPlan, options, type Plan } from "./design-ideas";
import { IdeaTile } from "./design-chooser";
import { requestWeeklyDesign } from "./weekly-design-action";
import { weeklyDesign } from "./weekly-design";
import type { Slide } from "./slide-design";
import css from "./design-chooser.module.css";

type Props={
  day:string; revision:number; confirmed:boolean; demo:boolean; locked:boolean; large:boolean;
  slides:Slide[]; original:Slide[]; drafts:Slide[]; plans:Record<number,Plan>; replay?:Plan[];
  apply:(next:Slide[])=>void; undo?:()=>void; validate:(slide:Slide,index:number)=>Promise<boolean>;
};

type Session={source:Slide[]; large:boolean; rows:ReturnType<typeof weeklyDesign>; local:boolean};

export function WeeklyBoard({day,revision,confirmed,demo,locked,slides,original,drafts,large,plans,replay,apply,undo,validate}:Props){
  const ko=useLanguage().locale==="ko";
  const dialog=useRef<HTMLDialogElement>(null);
  const running=useRef(false);
  const [busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(false);
  const [batch,setBatch]=useState<Plan[]>();
  const [offline,setOffline]=useState(false);
  const [error,setError]=useState("");
  const [warning,setWarning]=useState("");
  const [session,setSession]=useState<Session>();
  const [all,setAll]=useState(false);
  const [choices,choose]=useState<number[]>([]);
  const rows=session?.rows;
  const stale=slides!==session?.source || large!==session.large || locked;
  const count=choices.filter(k=>k>=0).length;
  const total=slides.filter(s=>!s.finished).length*3;
  if(!total)return null;

  async function open(local:boolean){
    if(running.current || locked)return;
    running.current=true;
    setBusy(true);setOffline(false);setError("");setWarning("");
    try {
      let chosen=local ? undefined : batch??replay;
      if(!local && !demo && !chosen){
        const response=await requestWeeklyDesign(day,revision,confirmed);
        if(!dialog.current)return;
        if("error" in response){
          const messages={
            changed:ko?"광고가 바뀌었어요. 최신 광고를 반영해 주세요.":"Refresh the announcements first.",
            denied:ko?"이 주의 AI 편집 권한을 확인해 주세요.":"Check your editing permissions for this week.",
            limit:ko?"AI 요청 한도에 도달했어요.":"AI request limit reached.",
            offline:ko?"AI에 연결할 수 없어요. 기본 시안으로 비교할 수 있어요.":"AI unavailable. Try studio suggestions."
          };
          setOffline(response.error==="offline"||response.error==="limit");
          setError(messages[response.error]);return;
        }
        chosen=response.plans;
        setBatch(chosen);
      }
      if(chosen && chosen.length!==slides.length)throw Error("count");
      const next=weeklyDesign(slides.map((slide,i)=>{
        const theme=original[i].theme;
        return {seed:{...slide,theme},plan:chosen?.[i]??plans[i]??studioPlan(theme)};
      }));
      setAll(false);
      choose(next.map(({plan},i)=>{
        const s=slides[i], d=drafts[i];
        const edited=s.checked || s.finished || s.photo || s.frame || s.artId!==d.artId ||
          s.theme!==d.theme || s.composition!==d.composition || s.typography!==d.typography;
        return edited ? -1 : options.indexOf(plan.pick);
      }));
      setSession({source:slides,large,rows:next,local:!chosen});
      dialog.current?.showModal();
      if(dialog.current)dialog.current.scrollTop=0;
    }catch{setError(ko?"시안을 준비하지 못했어요. 다시 시도해 주세요.":"Could not prepare designs. Try again.");}
    finally {running.current=false;setBusy(false);}
  }

  async function commit(){
    if(stale || !rows || checking || !count)return;
    setChecking(true);setWarning("");
    try {
      const next=slides.slice();
      for(const [i,k] of choices.entries()){
        if(k<0 || slides[i].finished)continue;
        const candidate=rows[i].designs[k];
        if(!await validate(candidate,i)){
          setWarning(ko?(i+1)+"번 문구를 줄이거나 다른 안을 선택해 주세요.":"Shorten slide "+(i+1)+" or choose a different design.");
          return;
        }
        next[i]=candidate;
      }
      if(!dialog.current?.open)return;
      apply(next);
      dialog.current.close();
    }catch{setWarning(ko?"시안을 확인하지 못했어요. 다시 시도해 주세요.":"Could not verify designs. Try again.");}
    finally{setChecking(false);}
  }

  const title=ko?"한 주 추천":"Weekly picks";
  const pickOnly=ko?"한 장씩 보기":"One per slide";
  return <div className={css.chooser}>
    <div className={css.week}>
      <div>
        <strong>{ko?"이번 주 광고":"This week"} · {day}</strong>
        <small>{ko?total/3+"건 × 3안 · 총 "+total+"개":total/3+" × 3 · "+total+" designs"}</small>
      </div>
      <button type="button" disabled={locked||busy} aria-haspopup="dialog" onClick={()=>open(false)}>
        {busy?(ko?"한 주 시안 만드는 중…":"Designing…"):batch?(ko?"AI 시안 다시 보기":"Review AI designs"):replay?(ko?"이번 주 AI 시안 보기":"View weekly AI designs"):
          demo?(ko?"이번 주 시안 체험하기":"Try weekly designs"):(ko?"이번 주 AI 시안 만들기":"Design this week with AI")}
      </button>
    </div>
    <div className={css.row}>
      <small role="status">{error || (demo || batch ?
        (ko?"추가 AI 호출 없이 비교해요.":"Review without another AI call."):
        (ko?"원문과 이름은 보내지 않고 AI 요청 한 번으로 한 주를 추천해요.":"One AI request for all picks. No names or copy are sent."))}</small>
      {offline&&!demo&&!batch&&<button type="button" disabled={busy||locked} onClick={()=>open(true)}>{ko?"AI 없이 시안 보기":"View without AI"}</button>}
      {undo&&<button type="button" disabled={busy||locked} onClick={undo}>{ko?"일괄 적용 취소":"Undo batch"}</button>}
    </div>
    <dialog className={css.board} ref={dialog} aria-label={title} onCancel={e=>{if(checking)e.preventDefault();}}
      onClose={()=>setSession(undefined)} onClick={e=>{if(!checking&&e.target===e.currentTarget)dialog.current?.close();}}>
      <div className={css.sheet}>
        <div className={css.row+" "+css.top}>
          <strong>{title} · {slides.length}</strong>
          <div className={css.row}>
            <button type="button" disabled={checking} onClick={()=>{setAll(!all);if(dialog.current)dialog.current.scrollTop=0;}}>
              {all?pickOnly:ko?"전체 시안 "+total+"개":"All "+total+" designs"}</button>
            <button type="button" disabled={checking} onClick={()=>dialog.current?.close()}>{ko?"닫기":"Close"}</button>
          </div>
        </div>
        <small>{session?.local?(ko?"스튜디오 기본 조합":"Studio mix"):(ko?"AI 디자인":"AI designs")} · {ko?
          "예배 순서에 맞춰 색감과 구도를 조합했어요. 선택한 안을 다시 누르면 적용에서 빠져요. 직접 꾸민 장과 검토한 장은 기본 선택에서 제외해요.":
          "Balanced for worship order. Tap again to exclude a pick. Custom and reviewed designs start unselected."}</small>
        <div className={all?css.sheetRows:css.grid}>{rows?.map(({seed,plan,designs},i)=>
          <div key={i} className={css.item}>
            <div className={css.row}>
              <strong>{i+1} · {seed.phase==="start"?(ko?"시작":"Opening"):(ko?"예배 후":"Closing")} · {seed.title}</strong>
              {!slides[i].finished && <label className={css.include}>
                <input type="checkbox" checked={choices[i]>=0} disabled={checking} aria-label={seed.title+(ko?" 적용":" apply")}
                  onChange={()=>{setWarning("");choose(prev=>prev.map((old,j)=>j!==i?old:old<0?options.indexOf(plan.pick):-1));}}/>
                {ko?"적용":"Include"} · {ko?"추천":"Pick"} {plan.pick}
              </label>}
            </div>
            {slides[i].finished?<small>{ko?"완성 PNG 유지":"Keeping finished PNG"}</small>:
            <div className={all?css.grid:css.single}>{designs.map((slide,k)=>{
              const recommended=options[k]===plan.pick;
              if(!all && k!==(choices[i]<0?options.indexOf(plan.pick):choices[i]))return null;
              return <IdeaTile key={k} slide={slide} letter={options[k]} recommended={recommended}
                active={choices[i]===k} large={large} onSelect={()=>{
                  if(checking)return;
                  setWarning("");
                  choose(prev=>prev.map((old,j)=>i===j?(old===k?-1:k):old));
                }}/>;
            })}</div>}
          </div>)}</div>
        <div className={css.row+" "+css.apply}>
          <small role="status">{stale?(ko?"광고가 바뀌었어요. 다시 열어 주세요.":"Slides changed. Reopen this view."):
            warning||(ko?"현재 편집에만 적용돼요.":"Applies to this edit only.")}</small>
          <button type="button" className={css.primary} disabled={!count||stale||checking} onClick={commit}>
            {checking?(ko?"확인 중…":"Checking…"):ko?"선택한 "+count+"장 적용":"Apply "+count+" slides"}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
