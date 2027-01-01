"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { ApprovedSlides } from "../../announcements/approved-slides";
import { IdeaTile } from "../../announcements/design-chooser";
import { weeklyDesign } from "../../announcements/weekly-design";
import { options } from "../../announcements/design-ideas";
import { exampleProof, readProof } from "../../announcements/idea-proof";
import css from "../../announcements/design-chooser.module.css";

export function IdeasDemo(){
  const ko=useLanguage().locale==="ko";
  const [original,setOriginal]=useState(exampleProof);
  const [weekly,setWeekly]=useState(true);
  const [only,setOnly]=useState(false);
  const [proof,setProof]=useState(()=>({...original,rows:weeklyDesign(original.rows)}));
  const [local,setLocal]=useState(false);
  const [error,setError]=useState(false);
  const [index,select]=useState<number>();
  const [choices,setChoices]=useState(()=>proof.rows.map(row=>options.indexOf(row.plan.pick)));
  const heading=useRef<HTMLHeadingElement>(null);
  const busy=useRef(false);
  function load(next:typeof proof,personal:boolean){
    setOriginal(next);setWeekly(true);setOnly(false);
    compare(next,true);
    setLocal(personal);setError(false);select(undefined);
  }
  function compare(input:typeof original,balance:boolean) {
    const rows=balance?weeklyDesign(input.rows):input.rows;
    setWeekly(balance);setProof({...input,rows});setChoices(rows.map(r=>options.indexOf(r.plan.pick)));
  }
  function switchView(to?:number) {
    if(index!==undefined && document.querySelector('#approved-slides [data-pwa-blocked="true"]') &&
      !window.confirm(ko?"체험 중 편집한 내용은 저장되지 않아요. 비교 화면으로 돌아갈까요?":"Discard preview edits and return to the comparison?"))return;
    select(to);heading.current?.focus();heading.current?.scrollIntoView({block:"center"});
  }
  return <main className={"main-content "+css.gallery}>
    <div className={css.row}><small>NEWAVE　/　{proof.day}　·　{local?(ko?"내 기기에서 열림":"Local file"):(ko?"예시 광고":"Sample copy")}</small>
      {index===undefined?<div className={css.row}>
        {local&&<button type="button" onClick={()=>load(exampleProof(),false)}>{ko?"파일 닫기":"Close file"}</button>}
        <label>{ko?"시안 파일 열기":"Open design file"}<input type="file" accept=".json" onChange={async e=>{
          const file=e.target.files?.[0];e.target.value="";
          if (!file||busy.current) return;
          busy.current=true;
          try {if(file.size>100000)throw Error("size");load(readProof(await file.text()),true);}
          catch {setError(true);}
          finally{busy.current=false;}
        }}/></label>
      </div>:<button type="button" onClick={()=>switchView()}>{ko?"← 전체 시안":"← All designs"}</button>}</div>
    <h1 tabIndex={-1} ref={heading}>{index===undefined?(ko?"광고 시안 비교":"Compare designs"):proof.rows[index].seed.title}</h1>
    {error&&<p role="alert">{ko?"시안 비교용 JSON 파일을 확인해 주세요.":"Check the comparison JSON file."}</p>}
    {index===undefined ? <>
      <p>{ko?"시안을 누르면 스튜디오에서 편집해 볼 수 있어요. 파일은 이 기기에서만 열리며 체험 중 변경 사항은 저장되지 않아요.":"Select a design to edit. Files stay on this device and demo edits are temporary."}</p>
      <div className={css.row}>
        <div className={css.switch}>
          <button type="button" aria-pressed={weekly} onClick={()=>compare(original,true)}>{ko?"한 주 추천":"Weekly picks"}</button>
          <button type="button" aria-pressed={!weekly} onClick={()=>compare(original,false)}>{ko?"개별 추천":"Individual picks"}</button>
        </div>
        <button type="button" aria-pressed={only} onClick={()=>setOnly(!only)}>{only?
          (ko?"시안 전체 보기":"Show all designs"):(ko?"추천만 보기":"Show picks only")}</button>
      </div>
      <small>{weekly?(ko?"광고 순서에 맞춰 원화와 색감, 글꼴이 반복되지 않도록 골랐어요.":"Balances artwork, color and fonts across announcements."):
        (ko?"각 광고를 따로 보고 고른 조합이에요.":"Each announcement is considered separately.")}</small>
      {proof.rows.map(({seed,plan,designs},i)=><section key={i} className={css.item}>
        <div className={css.row}><h2>{String(i+1).padStart(2,"0")}　{seed.title}</h2><small>
          {seed.phase==="end"?(ko?"예배 후":"Closing"):(ko?"예배 시작":"Opening")}　·　{ko?"추천":"Pick"} {plan.pick}
        </small></div>
        <div className={only?css.single:css.grid}>{designs.map((s,j)=>only && options[j]!==plan.pick?null:<IdeaTile key={j} slide={s} recommended={options[j]===plan.pick} active={j===choices[i]}
          letter={options[j]} onSelect={()=>{setChoices(prev=>prev.map((v,k)=>i===k?j:v));switchView(i);}}/>)}</div>
      </section>)}
    </>:<ApprovedSlides initiallyOpen day={proof.day} demo="ideas" revision={1} confirmed={false} refreshing={false} refresh={()=>{}}
        rows={[{phase:proof.rows[index].seed.phase,title:proof.rows[index].seed.title,body:proof.rows[index].seed.body,url:"",category:""}]}
        idea={{slide:proof.rows[index].designs[choices[index]],theme:proof.rows[index].seed.theme,plan:proof.rows[index].plan}}/>}
  </main>;
}
