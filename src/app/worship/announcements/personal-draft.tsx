"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { personalProject } from "./project-archive";
import { readCopy, uploadCopy } from "./archive-transfer";
import type { Slide } from "./slide-design";
import { workingFile } from "./slide-reconcile";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

type Props = {
  day:string; revision:number; owner:string; slides:Slide[]; large:boolean;
  edition:{ original:Slide[]; drafts:Slide[] }; locked:boolean; unsaved:boolean;
  onSaved:(slides:Slide[], large:boolean)=>void;
  onOpen:(file:File)=>Promise<boolean | undefined>;
};

export function PersonalDraft({day,revision,owner,slides,large,edition,locked,unsaved,onSaved,onOpen}: Props) {
  const ko = useLanguage().locale === "ko";
  const [state,setState] = useState<"checking"|"offer"|"idle"|"saving"|"failed"|"restoring">("checking");
  const [stamp,setStamp] = useState("");
  const [retry,setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    personalProject(day, revision, owner, "inspect").then(result => {
      if (!active) return;
      if (result.status !== "ok") { setState("failed"); return; }
      setStamp(result.value.stamp);
      setState(result.value.stamp ? "offer" : "idle");
    }).catch(() => { if (active) setState("failed"); });
    return () => { active = false; };
  }, [day,revision,owner,retry]);

  // Keep writes serial. Edits that arrive during a write schedule the next
  // snapshot only after Storage confirms the previous one.
  useEffect(() => {
    if (!unsaved || locked || state !== "idle") return;
    const timer = setTimeout(async () => {
      setState("saving");
      try {
        const raw = workingFile(day,revision,edition,slides,large);
        const target = await personalProject(day,revision,owner,"write",stamp);
        if (target.status !== "ok" || !target.value.url) throw Error("conflict");
        await uploadCopy(target.value.url,"current.json",raw,!!stamp);
        const check = await personalProject(day,revision,owner,"inspect");
        if (check.status !== "ok" || !check.value.stamp || check.value.stamp === stamp) throw Error("save");
        setStamp(check.value.stamp);
        onSaved(slides,large);
        setState("idle");
      } catch { setState("failed"); }
    }, 4000);
    return () => clearTimeout(timer);
  }, [day,revision,owner,slides,large,edition,locked,unsaved,state,stamp,onSaved]);

  async function resume() {
    setState("restoring");
    try {
      const link = await personalProject(day,revision,owner,"open",stamp);
      if (link.status !== "ok" || !link.value.url) throw Error("open");
      const opened = await onOpen(await readCopy(link.value.url,"current.json"));
      setState(opened ? "idle" : "offer");
    } catch { setState("failed"); }
  }

  if (state === "offer") return <div className={css.actions}>
    <small>{ko?"내 자동 저장본":"My draft"} · {new Date(stamp).toLocaleString(ko?"ko-KR":"en-US",{timeZone:"America/Los_Angeles"})} PT</small>
    <button type="button" className={ui.compactAction} disabled={locked} onClick={resume}>{ko?"이어서 편집":"Resume draft"}</button>
    <button type="button" className={ui.textAction} disabled={locked} onClick={()=>{
      if (window.confirm(ko?"다음 자동 저장 시 이전 초안을 교체합니다. 계속할까요?":"Replace the old draft on the next autosave?")) setState("idle");
    }}>{ko?"현재 작업 유지":"Keep current work"}</button>
  </div>;
  if (state === "failed") return <div className={css.actions}>
    <small role="alert">{ko?"자동 저장 중단 · 다른 창의 변경이나 연결을 확인하고 초안 파일을 받아 두세요.":"Autosave paused. Check other edits or your connection and download a backup."}</small>
    <button className={ui.textAction} type="button" onClick={()=>{setState("checking");setRetry(n=>n+1);}}>{ko?"다시 확인":"Check again"}</button>
  </div>;
  return <small role="status">{state === "idle" ? (ko?"내 계정에 자동 저장 · 비공개":"Autosave · Private to my account")
    : state === "saving" ? (ko?"자동 저장 중…":"Saving…") : (ko?"내 초안 확인 중…":"Checking draft…")}</small>;
}
