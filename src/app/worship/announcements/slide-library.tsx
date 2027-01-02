"use client";

import { Archive, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { archiveDays, pastProjects, recentArtwork, type TeamCopy } from "./project-archive";
import { loadTeamFile, readCopy } from "./archive-transfer";
import { archiveDesigns, reuseDesign } from "./archive-design";
import { IdeaTile } from "./design-chooser";
import type { Slide } from "./slide-design";
import css from "./design-chooser.module.css";
import ui from "./announcement-ui.module.css";

export type SampleArchive = { mine: Slide[]; team: Slide[] };

type Props = {
  day:string; revision:number; owner?:string; current:Slide; large:boolean; locked:boolean;
  sample?:SampleArchive;
  onApply:(slide:Slide)=>void;
};

export function SlideLibrary({day,revision,owner,sample,current,large,locked,onApply}:Props) {
  const ko = useLanguage().locale === "ko";
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const [dates,setDates] = useState<string[]>([]);
  const [week,setWeek] = useState("");
  const [copies,setCopies] = useState<TeamCopy[]>([]);
  const [version,setVersion] = useState(0);
  const [selected,setSelected] = useState(-1);
  const [records,setRecords] = useState<Slide[]>([]);
  const [offset,setOffset] = useState(0);
  const [more,setMore] = useState(false);
  const [status,setStatus] = useState("");
  const candidates = useMemo(()=>records.map(slide=>reuseDesign(current,slide)),[current,records]);
  const title = ko?"슬라이드 보관함":"Slide archive";

  async function load(source: string | File, index=0) {
    const id = ++request.current;
    setSelected(-1); setRecords([]); setMore(false);
    setStatus(ko?"불러오는 중…":"Loading…");
    try {
      let rows:Slide[] = [];
      if (source instanceof File) {
        if (source.size > 32_000_000) throw Error("size");
        rows = archiveDesigns(await source.text());
        setWeek("file"); setCopies([]);
      } else if (sample) {
        const team = source === "sample-team";
        setWeek(team ? "sample-team" : "mine");
        setCopies([]);
        rows = team ? sample.team : sample.mine;
      } else if (owner) {
        let fallback = "";
        if (source === "initial") {
          const result = await archiveDays(day,owner,revision);
          if (id !== request.current) return;
          if (result.status !== "ok") throw Error("dates");
          setDates(result.value);
          fallback = result.value[0];
          source = "mine";
        }
        setWeek(source);
        if (source === "mine") {
          setCopies([]);
          const result = await recentArtwork(day,revision,owner,index);
          if (id !== request.current) return;
          if (result.status !== "ok") throw Error("uploads");
          if (!result.value.length && fallback) { void load(fallback); return; }
          let total = 0;
          for (const copy of result.value) {
            if (total && total + copy.bytes > 24_000_000) break;
            const file = await readCopy(copy.url,copy.file,copy.bytes);
            if (id !== request.current) return;
            rows.push(archiveDesigns(await file.text())[0]);
            total += copy.bytes;
          }
          setOffset(index);
          setMore(rows.length < result.value.length || result.value.length === 12);
        } else {
          const projects = await pastProjects(source);
          if (id !== request.current) return;
          if (!projects) throw Error("approval");
          setCopies(projects.copies); setVersion(index);
          const copy = projects.copies[index];
          if (copy) {
            const response = await loadTeamFile(source,projects.revision,copy);
            if (response.status !== "ok") throw Error("copy");
            rows = archiveDesigns(await response.value.text(),{day:source,revision:projects.revision});
          }
        }
      }
      if (id !== request.current) return;
      setRecords(rows);
      setStatus(rows.length ? "" : ko?"저장된 슬라이드가 없습니다.":"No saved slides.");
    } catch {
      if (id === request.current) setStatus(ko?"열 수 없습니다. 광고 확정 상태나 작업 파일을 확인하세요.":"Check approval or the project file.");
    }
  }

  return <>
    <button type="button" className={ui.textAction} disabled={locked} aria-haspopup="dialog" onClick={()=>{
      dialog.current?.showModal();
      if (owner || sample) void load("initial");
    }}><Archive size={17} aria-hidden/>{title}</button>
    <dialog ref={dialog} className={css.board} aria-label={title} onClose={()=>{
      request.current++; setRecords([]); setWeek(""); setCopies([]); setStatus(""); setSelected(-1);
    }}>
      <div className={css.sheet+" "+css.chooser}>
        <div className={css.row+" "+css.top}>
          <strong>{title} · {current.title}</strong>
          <button className={ui.iconAction} type="button" aria-label={ko?"닫기":"Close"} onClick={()=>dialog.current?.close()}><X size={20}/></button>
        </div>
        <div className={css.row}>
          {(owner || sample) && <select aria-label={ko?"보관함 선택":"Archive source"} value={week} onChange={e=>void load(e.target.value)}>
            <option value="mine">{ko?"내 업로드·사용 기록 · 최신순":"My uploads & recent designs"}</option>
            {sample && <option value="sample-team">{ko?"지난주 팀 보관함 · 예시":"Last week's team archive · Sample"}</option>}
            {week==="file"&&<option value="file" disabled>{ko?"작업 파일":"Project file"}</option>}
            {dates.map(date=><option key={date} value={date}>{date} · {ko?"팀 승인본":"Team archive"}</option>)}
          </select>}
          {copies.length>1 && <select value={version} aria-label={ko?"승인본 선택":"Version"} onChange={e=>void load(week,Number(e.target.value))}>
            {copies.map((copy,i)=><option key={copy.file} value={i}>
              {new Date(copy.savedAt).toLocaleString(ko?"ko-KR":"en-US",{timeZone:"America/Los_Angeles"})} PT
            </option>)}
          </select>}
          <label className={css.fileButton}>{ko?"지난 작업 파일 열기":"Browse a project file"}
            <input type="file" accept=".json" onChange={e=>{
              const file=e.target.files?.[0]; e.target.value=""; if (file) void load(file);
            }}/>
          </label>
        </div>
        <small>{ko?"이번 광고 문구로 미리 봅니다. 완성 PNG는 원본 그대로 표시됩니다.":"Preview with current copy. Finished PNGs appear unchanged."}</small>
        {status && <p role="status">{status}</p>}
        <div className={css.grid}>{candidates.map((s,i)=><IdeaTile key={i} letter={String(i+1)}
          caption={(s.finished?"PNG · ":"") + (records[i].title || (ko?"제목 없음":"Untitled"))}
          recommended={false} active={selected===i} onSelect={()=>setSelected(i)} slide={s} large={large}/>)}</div>
        {week==="mine" && (offset>0 || more) && <div className={css.row}>
          {offset>0 && <button type="button" onClick={()=>void load("mine")}>{ko?"최신순으로":"Newest"}</button>}
          {more && <button type="button" onClick={()=>void load("mine",offset+records.length)}>{ko?"이전 기록":"Older"}</button>}
        </div>}
        <div className={css.row+" "+css.apply}>
          <small>{candidates[selected]?.finished ? (ko?"원본 날짜·문구·QR이 그대로 남습니다. 다시 확인하세요.":"Original dates, text and QR remain. Verify before use.")
            : ko?"이 광고 한 장만 변경됩니다.":"Only this slide will change."}</small>
          <button className={css.primary} disabled={locked || !candidates[selected]} type="button" onClick={()=>{
            onApply(candidates[selected]); dialog.current?.close();
          }}>{candidates[selected]?.finished ? (ko?"완성 PNG 사용":"Use PNG") : (ko?"디자인 적용":"Apply design")}</button>
        </div>
      </div>
    </dialog>
  </>;
}
