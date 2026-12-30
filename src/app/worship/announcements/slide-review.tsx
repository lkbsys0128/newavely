"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { slideAction, type SlideResponse } from "./slide-action";
import { screenProof, type Risk } from "./slide-quality";
import css from "./announcement-ui.module.css";
import ui from "./slide-output.module.css";

type Props={
  archive?:boolean; ko:boolean; day:string; revision:number; parent:string; n:number; label:string; page:number;
  proof?:string; symbols:string; disabled:boolean; refresh:()=>Promise<void>;
};
type Version=NonNullable<SlideResponse["versions"]>[number];
function when(date:string,ko:boolean){
  return new Intl.DateTimeFormat(ko?"ko-KR":"en-US",{
    timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric", hour12: true,minute:"2-digit",second:"2-digit"
  }).format(new Date(date))+" PT";
}
export function SlideReview({archive,ko,day,revision,parent,n,label,page,proof,symbols,disabled,refresh}:Props){
  const modal=useRef<HTMLDialogElement>(null);
  const [issues,setIssues]=useState<Risk[]>();
  const [list,setList]=useState<Version[]>([]);
  const [choice,setChoice]=useState<Version>();
  const [previous,setPrevious]=useState<string>();
  const [confirm,setConfirm]=useState(false);
  const [pending,setPending]=useState<"history"|"compare"|"restore">();
  const [error,setError]=useState("");
  const lock=useRef(false);
  const input={date:day,revision,parent,single:n};
  const words:Record<Risk,string>=ko?{
    edge:"가장자리 글자 잘림 의심",gap:"기호 누락 의심 · 긴 공백 감지",symbols:"기호 표시 확인",
    contrast:"글자와 배경의 대비 확인",small:"작은 글씨 확인",unknown:"글자 영역을 구분하기 어려워요. 원본을 확인해 주세요."
  }:{edge:"Possible clipping",gap:"Wide gap · check missing punctuation",symbols:"Check punctuation",
    contrast:"Check text contrast",small:"Check small text",unknown:"Text could not be isolated. Check the PNG."};
  useEffect(()=>{
    let cancelled=false;
    const id=window.setTimeout(async()=>{
      const flags:Risk[]=proof?await screenProof(proof,symbols):["unknown"];
      if(!cancelled)setIssues(flags);
    },n*75);
    return ()=>{cancelled=true;window.clearTimeout(id);};
  },[proof,symbols,n]);
  async function request(action:"history"|"compare"|"restore",target?:Version){
    if(lock.current||disabled||action!=="history"&&!target)return;
    lock.current=true;setPending(action);setError("");setConfirm(false);
    if(action==="history"){
      setList([]);setChoice(undefined);setPrevious(undefined);
      modal.current?.showModal();modal.current?.scrollTo(0,0);
    }
    if(action==="compare"){setChoice(target);setPrevious(undefined);}
    try{
      const result=action==="history"?await slideAction({...input,action}):
        action==="compare"?await slideAction({...input,action,source:target!.id}):
        await slideAction({...input,action,source:target!.id});
      if(result.error==="denied"||result.error==="changed"){
        modal.current?.close();await refresh();return;
      }
      if(result.error==="limit"){setError(ko?"24시간 작업 한도에 도달했습니다.":"Daily limit reached.");return;}
      if(action==="history"&&result.versions){
        setList(result.versions);
      }else if(action==="compare"&&result.previous)setPrevious(result.previous);
      else if(action==="restore"&&result.stage==="stored"&&result.id){
        modal.current?.close();await refresh();
      }else throw Error();
    }catch{
      setError(action==="restore"?(ko?"복원 결과를 확인할 수 없습니다. 창을 닫고 제작 현황을 확인해 주세요.":"Check the board before retrying."):
        (ko?"이력 또는 이전 파일을 확인하지 못했습니다.":"Could not verify this version."));
    }finally{lock.current=false;setPending(undefined);}
  }
  const latest=list.find(v=>v.current);
  const older=list.filter(v=>!v.current);
  const keyRisk=issues?.find(x=>x==="gap"||x==="edge")??issues?.[0];
  const summary=!issues?(ko?"검사 중":"Checking"):keyRisk?words[keyRisk]:(ko?"자동 검사에서 경고 없음":"No automated flags");
  const restoreDisabled=!!pending||!!error||disabled;
  return <>
    <button type="button" className={ui.reviewLink} disabled={disabled||!!pending}
      aria-label={label+(ko?" 품질 검토 및 제작 이력":" quality and history")} onClick={()=>void request("history")}>
      <span>{summary}</span><b>{ko?"검토 · 이력":"Review"}</b>
    </button>
    <dialog ref={modal} className={ui.history} aria-label={label+(archive?(ko?" 검토 및 비교":" review and compare"):ko?" 검토 및 복원":" review and restore")}
      onCancel={e=>{if(pending==="restore")e.preventDefault();}}>
      <div className={ui.head}><strong>{label} · {archive?(ko?"검토 및 비교":"Review and compare"):ko?"검토 및 복원":"Review and restore"}</strong>
        <button type="button" className={css.iconAction} disabled={pending==="restore"} aria-label={ko?"닫기":"Close"} onClick={()=>modal.current?.close()}><X size={20}/></button>
      </div>
      <div className={ui.compare}>
        <figure>
          <figcaption>{ko?"현재":"Current"} · {page} {latest&&<small>{when(latest.created,ko)}</small>}</figcaption>
          {proof?<Image src={"data:image/png;base64,"+proof} width={480} height={270} unoptimized alt={label}/>:<p>{ko?"미리보기 없음":"No preview"}</p>}
        </figure>
        {previous&&choice&&<figure>
          <figcaption>{ko?"이전":"Previous"} · {choice.page} <small>{when(choice.created,ko)}</small></figcaption>
          <Image src={"data:image/png;base64,"+previous} width={480} height={270} unoptimized alt={ko?"이전 디자인":"Previous version"}/>
        </figure>}
      </div>
      <h3>{ko?"현재 이미지 자동 검사":"Current image check"}</h3>
      {issues?.length?<ul>{issues.map(r=><li key={r}>{words[r]}{(r==="symbols"||r==="gap")&&<b> {symbols}</b>}</li>)}</ul>:<p>{summary}</p>}
      <p>{ko?"축소본의 글자 크기, 대비, 여백을 추정합니다. 장식이 글자로 인식될 수 있어요. 기호와 잘림은 원본 PNG에서도 확인해 주세요.":"Estimates size, contrast and spacing from a thumbnail. Check punctuation and cropping on the PNG."}</p>
      <h3>{ko?"제작 이력":"Render history"}</h3>
      <p>{ko?"같은 확정본에서 최근 제작한 32건 중 이 광고의 검증된 파일만 표시합니다.":"Verified files for this slide from the last 32 renders of this revision."}</p>
      {pending&&<p role="status">{pending==="restore"?(ko?"복원 중…":"Restoring…"):(ko?"저장 기록 확인 중…":"Checking stored files…")}</p>}
      {!!error&&<p role="alert">{error}</p>}
      {!pending&&!error&&!older.length&&<p>{ko?"비교할 이전 파일이 없습니다.":"No earlier file to compare."}</p>}
      {older.map(v=><button type="button" key={v.id} className={ui.version} disabled={!!pending}
        aria-pressed={choice?.id===v.id} onClick={()=>void request("compare",v)}>
        <span>{ko?"서식":"Template"} {v.page} · {when(v.created,ko)}</span>
        <b>{v.occupied?(ko?"다른 광고에서 사용 중":"In use"):v.same?(ko?"동일 파일":"Same file"):(ko?"비교":"Compare")}</b>
      </button>)}
      {!archive&&choice&&previous&&!choice.occupied&&!choice.same&&<div className={ui.restore}>
        <p>{ko?`이 광고만 ${page}번에서 ${choice.page}번 서식의 저장된 PNG로 복원합니다. 현재 파일도 이력에 남습니다. 메일 발송은 없습니다.`:
          `Restore only this slide from template ${page} to the saved PNG for ${choice.page}. Current files stay in history. No email will be sent.`}</p>
        <div className={ui.actions}>{confirm?<>
          <button type="button" className={css.textAction} onClick={()=>setConfirm(false)}>{ko?"취소":"Cancel"}</button>
          <button type="button" className={css.action} disabled={restoreDisabled} onClick={()=>void request("restore",choice)}>{ko?"이 한 장 복원 확정":"Confirm restore"}</button>
        </>:<button type="button" className={css.action} disabled={restoreDisabled} onClick={()=>setConfirm(true)}>{ko?"이 버전으로 복원":"Restore this version"}</button>}</div>
      </div>}
    </dialog>
  </>;
}
