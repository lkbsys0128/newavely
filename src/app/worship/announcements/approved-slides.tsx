"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Layers, RefreshCw } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { slideAction, type SlideJob, type SlideResponse, type SlideInput } from "./slide-action";
import css from "./weekly-review.module.css";
import ui from "./slide-output.module.css";

const stopped = ["stored","failed","expired","uncertain"];
export function ApprovedSlides({ day, revision }: { day:string; revision:number }) {
  const {t} = useLanguage();
  const [info, setInfo] = useState<SlideResponse>();
  const [job, setJob] = useState<SlideJob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SlideResponse["error"]>();
  const [choices, setChoices] = useState<number[]>([]);
  const lock = useRef(false);
  const active = !!job && !stopped.includes(job.stage);
  const refresh = useCallback(async (action:"week"|"status")=>{
    if(lock.current)return;
    lock.current=true;
    try {
      const result = await slideAction({date:day,revision,action});
      if(result.error) {
        setError(result.error);
        if(result.error==="changed"||result.error==="denied"){ setInfo(undefined);setJob(undefined); }
        return;
      }
      if(action==="week" && result.items){
        setInfo(result);
        setChoices(result.items.map(x=>x.templateNumber));
      }
      setJob(result.jobs?.[0]);
      setError(undefined);
    } catch {setError("failed");} finally {lock.current=false;}
  },[day,revision]);
  useEffect(()=>{
    const id=window.setTimeout(()=>void refresh("week"),0);
    return ()=>window.clearTimeout(id);
  },[refresh]);
  useEffect(()=>{
    if(!active)return;
    const tick=()=>{if(!document.hidden)void refresh("status");};
    const id=window.setInterval(tick,30000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",tick);};
  },[active,refresh]);
  async function act(input:SlideInput, single?:number) {
    if(lock.current)return;
    lock.current=true; setBusy(true); setError(undefined);
    try{
      const r=await slideAction(input);
      if(r.error){setError(r.error);return;}
      if(r.job)setJob(r.job);
      if(job && r.urls)await (await import("./slide-files")).downloadSlides(day,job,r.urls,single);
    }catch{ setError("failed"); }finally{lock.current=false;setBusy(false);}
  }
  const issue = !choices.length || choices.includes(0) || choices.length!==new Set(choices).size || info?.items?.some(i=>i.flagged);
  const blocked = error==="denied" || error==="changed";
  return <section id="approved-slides" className={ui.panel} aria-labelledby="slides-heading">
    <div className={css.listHeading}>
      <h2 id="slides-heading">{t("slideHead")} <small>Preview · v{revision}</small></h2>
      <button disabled={busy} onClick={()=>void refresh("week")}><RefreshCw size={15}/>{t("slideRefresh")}</button>
    </div>
    <p>{t("slideInfo")}</p>
    {info?.items && <details open={!!issue}>
      <summary>{t("slideTemplate")} · {choices.length}</summary>
      {info.items.map((item,i)=><label key={item.number}>
        <span>{item.number}. {item.label} {item.flagged && t("slideCheck")}</span>
        <select value={choices[i]} disabled={active||busy} onChange={e=>{
          const value=Number(e.target.value);
          setChoices(prev=>prev.map((v,j)=>i===j?value:v));
        }}>
          <option value={0}>{t("slidePick")}</option>
          {info.templates?.map(n=><option key={n} value={n}>{t("slideTemplate")} {n}</option>)}
        </select>
      </label>)}
    </details>}
    <div role="status" aria-live="polite">
      {error?t(error==="changed"?"slideChanged":error==="denied"?"slideDenied":error==="review"?"slideReview":"slideFail"):
        busy?t("slideBusy"):issue&&info?t("slideReview"):!info?t("slideBusy"):null}
      {job && !blocked && <p>{active?t("slideWait"):job.stage==="stored"?t("slideStored"):t("slideFail")} · {job.count}/{job.total}</p>}
    </div>
    {info && !active && <button className={css.primary} disabled={busy||!!issue||blocked}
      onClick={()=>void act({date:day,revision,action:"start",choices})}><Layers size={17}/>{t("slideStart")} · {choices.length}</button>}
    {job && !blocked && <div className={ui.output}>
      {job.copy && <a href={"https://www.miricanvas.com/v2/ko/design2/"+job.copy} target="_blank" rel="noreferrer">{t("slideCopy")}<ExternalLink size={15}/></a>}
      {job.stage==="stored" && <>
        <button disabled={busy} onClick={()=>void act({date:day,revision,action:"download",id:job.id})}><Download size={16}/>{t("slideZip")}</button>
        <details><summary>{t("slideFiles")}</summary>
          {job.files.map(f=><button key={f.n} disabled={busy}
            onClick={()=>void act({date:day,revision,action:"download",id:job.id},f.n)}>{f.n}. {f.label}<Download size={15}/></button>)}
        </details>
      </>}
    </div>}
  </section>;
}
