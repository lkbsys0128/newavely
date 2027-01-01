"use client";

import { useState } from "react";
import { PreviewContext } from "@/components/preview-context";
import { useLanguage } from "@/components/language-provider";
import { ApprovedSlides } from "../../announcements/approved-slides";
import { readProof, type Idea } from "../../announcements/idea-proof";
import type { Plan } from "../../announcements/design-ideas";
import css from "../../announcements/design-chooser.module.css";

// Only allowlisted visual choices from one provider run. No source copy.
const directions:Plan[]=[
  {"scene":"dove","palette":"cobalt","font":"poster","size":88,"overlap":18,"graphic":112,"editorial":131,"pick":"A"},
  {"scene":"hands","palette":"butter","font":"poster","size":82,"overlap":24,"graphic":111,"editorial":108,"pick":"B"},
  {"scene":"city","palette":"original","font":"italic","size":79,"overlap":12,"graphic":115,"editorial":129,"pick":"C"},
  {"scene":"bloom","palette":"rose","font":"italic","size":84,"overlap":31,"graphic":104,"editorial":116,"pick":"B"},
  {"scene":"lake","palette":"pine","font":"poster","size":97,"overlap":10,"graphic":150,"editorial":107,"pick":"A"},
  {"scene":"friends","palette":"rose","font":"poster","size":86,"overlap":22,"graphic":118,"editorial":132,"pick":"C"},
];

function samples(ko:boolean):Idea[]{
  const copy:[Idea["theme"],string,string][] = ko ? [
    ["sky","예배 환영","함께 예배하는 모든 분을 환영합니다."],
    ["desk","새가족 등록 안내","예배 후 안내 데스크로 와 주세요."],
    ["scripture","성경 완독 축하","말씀을 함께 읽은 모든 분을 축복합니다."],
    ["flowers","새가족 수료","새가족 과정을 마친 분들을 환영해 주세요."],
    ["trip","겨울 수련회","1월 22일 금요일 저녁 7시 · 본당\n함께할 분은 신청해 주세요."],
    ["group","새로운 순 배정","순 편성표에서 이름을 확인하고\n순장님을 찾아가 주세요."],
  ] : [
    ["sky","Welcome","Welcome to Sunday worship."],
    ["desk","First visit","Meet us at the welcome desk after worship."],
    ["scripture","Reading together","Congratulations to this month's Bible readers."],
    ["flowers","Welcome home","Celebrate our new members."],
    ["trip","Winter retreat","Friday, Jan 22 at 7 PM\nRemember to RSVP."],
    ["group","Small groups","Check the group list and meet your leader."],
  ];
  return copy.map(([theme,title,body],i)=>({theme,title,body,phase:i<2?"start":"end",plan:directions[i]}));
}

export function WeeklyDemo(){
  const ko=useLanguage().locale==="ko";
  const [file,setFile]=useState<{day:string;revision:number;items:Idea[];version:number}>();
  const [error,setError]=useState(false);
  const items=file?.items??samples(ko);
  return <main className="main-content"><PreviewContext worship /><div className={css.gallery}>
    <h1>{ko?"한 주 광고 스튜디오":"Weekly slide studio"}</h1>
    <p>{file?(ko?"내 시안 파일 · 브라우저에서만 열림":"Local designs · Only in this browser"):
      (ko?"예시 문구와 실제 AI 디자인을 사용해요. 추가 호출이나 팀 저장은 없어요.":
      "Sample copy with real AI designs. No new calls or team saves.")}</p>
    <div className={css.row}>
      <label>{ko?"내 시안 파일 열기":"Open local designs"}
        <input type="file" accept=".json" onChange={async e=>{
          const f=e.target.files?.[0];e.target.value="";
          if(!f)return;
          try {
            if(f.size>200000)throw Error("size");
            const {day,revision,rows}=readProof(await f.text());
            const items=rows.map(({seed,plan})=>({...seed,plan})).sort((a,b)=>Number(a.phase==="end")-Number(b.phase==="end"));
            setFile(prev=>({day,revision,items,version:(prev?.version??0)+1}));setError(false);
          }catch{setError(true);}
        }}/>
      </label>
      {file&&<button type="button" onClick={()=>{setFile(undefined);setError(false);}}>{ko?"예시로 돌아가기":"Reset sample"}</button>}
    </div>
    {error&&<small role="alert">{ko?"시안 파일을 확인해 주세요.":"Check the design file."}</small>}
    <ApprovedSlides key={file?.version??String(ko)} initiallyOpen demo="weekly" day={file?.day??"2027-01-03"}
      revision={file?.revision??1} confirmed={false} refreshing={false} refresh={()=>{}} replay={items}
      rows={items.map(({title,body,phase})=>({title,body,phase,url:"",category:""}))}/>
  </div></main>;
}
