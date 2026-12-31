"use client";
import "./slide-fonts.module.css";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useLanguage } from "@/components/language-provider";
import type { SlideProps } from "./approved-slides";
import { openWorkingFile, updateSlides, workingFile } from "./slide-reconcile";
import { checkSlideApproval, readSlideSource } from "./slide-action";
import { prepareSlides, screenSlide, themes, type Slide, type Theme } from "./slide-design";
import { render, photoBackground } from "./studio-render";
import { isEdition } from "./slide-series";
import { choices, compositions, compositionLabels } from "./slide-variants";
import { changeSlide, projectFile } from "./studio-project";
import { PosterPreview } from "./poster-preview";
import { PosterStage } from "./poster-stage";
import { TeamArchive } from "./team-archive";
import { posterNames } from "./slide-posters";
import { summarizeSlide } from "./slide-summary";
import { pngZip } from "./slide-files";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

// Positions in the small, text-free 4-by-4 swatch sheet. It loads only on demand.
const swatches = [
  "dawn", "scripture", "recruit", "mission", "course", "birthday", "table", "giving",
  "sky", "desk", "flowers", "night", "trip", "group", "letter", "notice",
] as const satisfies readonly Theme[];

const historyKey = "newavely:poster-styles";
function recommended(day: string, theme: Theme) {
  if (isEdition(theme)) return [...compositions];
  try {
    const history = JSON.parse(localStorage.getItem(historyKey) ?? "{}");
    const prior = history?.[theme];
    return choices(day, prior?.day < day ? prior.composition : undefined);
  } catch { return choices(day); }
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(Error("png")), "image/png"));
}

function save(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const hints: Record<Theme, [string, string]> = {
  dawn: ["기도회 날짜와 시간, 장소를 두 줄로 적으세요.", "Use two lines for the date, time and place."],
  scripture: ["읽을 범위와 참여 방법을 짧게 적으세요.", "Include the reading and how to join."],
  recruit: ["모집 대상과 신청 마감일을 먼저 적으세요.", "Lead with who can serve and the deadline."],
  mission: ["지역과 일정, 참여 방법을 적으세요.", "Add the location, dates and how to join."],
  course: ["대상과 교육 일정, 신청 방법을 적으세요.", "Include the audience, class dates and sign-up method."],
  birthday: ["공개 가능한 이름만 두 줄 이내로 적으세요.", "Use up to two lines of names cleared for display."],
  table: ["시간과 모이는 장소를 첫 줄에 적으세요.", "Put the time and meeting place first."],
  giving: ["나눔의 목적과 참여 방법을 적고 개인정보를 확인하세요.", "Add the purpose and giving details. Check for private information."],
  sky: ["짧은 환영 인사를 중앙에 배치합니다.", "Keep the centered welcome short."],
  desk: ["첫 줄에 이동할 장소를, 다음 줄에 세부 안내를 적으세요.", "Put directions first and details on the following lines."],
  flowers: ["이름을 쉼표나 줄바꿈으로 구분하면 같은 크기로 표시합니다.", "Separate Korean names with commas or line breaks for equal sizing."],
  night: ["첫 줄에는 날짜를, 다음 줄에는 시간과 장소를 적으세요.", "Put the date first, then time and venue on the next line."],
  trip: ["첫 줄에 일정과 장소를, 다음 줄에 신청 방법을 적으세요.", "Put dates and venue first, then sign-up details on a new line."],
  group: ["첫 줄에 가장 중요한 변경 사항을 적으세요.", "Put the most important change on the first line."],
  letter: ["개인 사정은 빼고 감사 인사를 짧게 적으세요.", "Keep the thank-you short and omit private details."],
  notice: ["제목과 안내를 짧게 적으세요.", "Use a short heading and message."],
};

function prepareEdition(rows: SlideProps["rows"], day: string, revision: number) {
  const original = prepareSlides(rows, day);
  const orders = original.map(s => recommended(day, s.theme));
  const drafts: Slide[] = original.map(screenSlide).map(summarizeSlide)
    .map((s, i) => ({ ...s, composition: orders[i][0] }));
  return { original, drafts, orders, revision };
}

export default function SlideStudio({ day, revision, rows, teamArchive, confirmed, refreshing }: SlideProps) {
  const { t, locale } = useLanguage();
  const ko = locale === "ko";
  const [edition, setEdition] = useState(() => prepareEdition(rows, day, revision));
  const { original, drafts, orders } = edition;
  const [slides, setSlides] = useState<Slide[]>(drafts);
  const [changes, setChanges] = useState<{ affected: number[]; conflicts: number[]; unmatched: number }>();
  const [backup, setBackup] = useState<string>();
  const [approved, setApproved] = useState(false);
  const [staging, setStaging] = useState(false);
  const checked = slides.filter(s => s.checked).length;
  const [sanctuary, setSanctuary] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [position, setPosition] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [fault, setFault] = useState<"size" | "load" | "">("");
  const preview = useRef<HTMLCanvasElement>(null);
  const codes = useRef<HTMLDivElement>(null);
  const exporting = useRef(false);
  // Keep the working deck across saves on this page. Wait for in-flight file
  // operations before switching editions so late results cannot replace it.
  if (edition.revision !== revision && !busy && !staging) {
    const next = prepareEdition(rows, day, revision);
    const { slides: merged, ...diff } = updateSlides(edition, slides, next, changes);
    if (diff.unmatched) setBackup(workingFile(day, edition.revision, edition, slides, sanctuary));
    setChanges(diff);
    setEdition(next);
    setSlides(merged);
    setPosition(diff.affected[0] ?? 0);
    setApproved(false);
    setFault("");
    setStatus("");
  }
  const locked = refreshing || busy || staging || revision !== edition.revision;
  const current = slides[position];
  const source = original[position];
  const draft = drafts[position];
  const menu = current && ((!current.url && !sanctuary) || (current.composition && current.composition !== "print")) ? posterNames : themes;
  const styles = current && current.theme !== original[position].theme ? compositions : orders[position];
  const summarized = draft && source.body !== draft.body;
  const tooLong = sanctuary
    ? (ko ? "큰 글씨로 읽을 수 있게 화면 문구를 줄여 주세요." : "Shorten the copy to keep it legible on the big screen.")
    : ko ? "화면에 맞도록 제목 또는 본문을 줄여 주세요." : "Shorten the title or body to fit the slide.";
  const failure = ko ? "슬라이드를 만들 수 없어요. 연결을 확인하고 다시 시도하세요." : "Could not render. Check your connection and try again.";

  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || !current) return;
    let stale = false;
    const buffer = document.createElement("canvas");
    buffer.width = 1920;
    buffer.height = 1080;
    canvas.getContext("2d")?.clearRect(0, 0, 1920, 1080);
    render(buffer, current, sanctuary, codes.current?.querySelector<SVGSVGElement>('[data-qr="'+position+'"] svg'))
      .then(ok => {
        if (stale) return;
        if (ok) canvas.getContext("2d")?.drawImage(buffer, 0, 0);
        setFault(ok ? "" : "size");
      })
      .catch(() => { if (!stale) setFault("load"); });
    return () => { stale = true; };
  }, [current, position, retry, sanctuary]);

  const recovery = backup && <button type="button" className={ui.textAction} onClick={() =>
    save(new Blob([backup], {type:"application/json"}), "Newave-"+day+"-previous.json")}>
    {ko ? "변경 전 작업 파일 받기" : "Download previous work"}
  </button>;
  if (!current) return <><p>{ko ? "시작·예배 후 광고를 한 건 이상 저장해 주세요." : "Save an opening or closing announcement to begin."}</p>{recovery}</>;

  async function saveDraft() {
    setBusy(true);
    try {
      const latest = await readSlideSource(day);
      if (!latest) { setStatus(t("slideDenied")); return; }
      const file = new Blob([workingFile(day, revision, edition, slides, sanctuary)], { type:"application/json" });
      if (file.size > 32000000) { setStatus(ko ? "사진을 줄여 32MB 이내로 저장하세요." : "Reduce photos to stay under 32 MB."); return; }
      save(file, "Newave-"+day+"-r"+revision+"-draft.json");
      setStatus(latest.revision !== revision ? t("slideChanged") : ko ? "이 기기에 초안을 저장했습니다." : "Draft saved to this device.");
    } catch {setStatus(failure);}
    finally {setBusy(false);}
  }

  function edit(patch: Partial<Slide>) {
    setStatus("");
    setApproved(false);
    setSlides(previous => previous.map((slide,i) => i === position ? changeSlide(slide, patch, drafts[i]) : slide));
  }

  async function importFile(file: File, photo: boolean) {
    setBusy(true);
    try {
      if (photo) {
        edit({ photo: await photoBackground(file), composition: current.composition === "paper" ? "paper" : "arch" });
      } else {
        if (file.size > 32000000) throw Error("size");
        const project = openWorkingFile(await file.text(), day, revision, edition);
        const latest = await readSlideSource(day);
        if (latest?.revision !== revision) { setStatus(t("slideChanged")); return; }
        setChanges({ affected: project.slides.map((_,i)=>i), conflicts: project.conflicts, unmatched: project.unmatched });
        setSlides(project.slides); setSanctuary(project.large); setApproved(false); setPosition(0);
        setStatus(ko ? "저장본을 열었습니다. 출력 전 내용을 확인하세요." : "Project loaded. Review before export.");
      }
    } catch {
      setStatus(photo ? (ko ? "8MB 이하 JPG·PNG·WebP 사진을 선택하세요." : "Choose a JPG, PNG or WebP up to 8 MB.")
        : (ko ? "같은 주일의 호환되는 작업 파일을 선택하세요." : "Choose a compatible project for this Sunday."));
    } finally { setBusy(false); }
  }

  async function download(all: boolean, approve = false) {
    if (!confirmed || locked || exporting.current) return;
    exporting.current = true;
    setBusy(true);
    const mount = preview.current;
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    try {
      const files: { name: string; data: ArrayBuffer }[] = [];
      for (const [i, slide] of slides.entries()) {
        if (!all && i !== position) continue;
        if (!mount?.isConnected) return;
        const number = String(i+1).padStart(2,"0");
        setStatus(number + " / " + slides.length);
        if (!slide.title.trim() || !slide.body.trim()) {
          setPosition(i);
          setStatus(ko ? "화면 제목과 본문을 입력해 주세요." : "Enter a slide title and copy.");
          return;
        }
        if ((approve || slide.review) && !slide.checked) {
          setPosition(i);
          setStatus(number + " · " + t("slideCheck"));
          return;
        }
        const ok = await render(canvas, slide, sanctuary, codes.current?.querySelector<SVGSVGElement>('[data-qr="'+i+'"] svg'));
        if (!ok) { setPosition(i); setStatus(number + " · " + tooLong); return; }
        if (approve) continue;
        const data = await (await png(canvas)).arrayBuffer();
        files.push({ name: number + "_" + slide.phase + ".png", data });
      }
      setStatus(t("slideBusy"));
      const approval = await checkSlideApproval(day, revision);
      if (approval !== "ok") {
        setStatus(t(approval === "changed" ? "slideChanged" : "slideDenied"));
        return;
      }
      if (!mount?.isConnected) return;
      const prefix = "Newave-" + day + "-r" + revision + (sanctuary ? "-screen" : "") + (!approve && !approved ? "-proof" : "");
      if (approve) {
        const json = new Blob([workingFile(day, revision, edition, slides, sanctuary)], { type: "application/json" });
        if (json.size > 32000000) { setStatus(ko ? "배경 사진을 줄여 32MB 이내로 저장하세요." : "Reduce photos to keep the project under 32 MB."); return; }
        save(json, prefix + ".json");
        setApproved(true);
        try {
          const history = JSON.parse(localStorage.getItem(historyKey) ?? "{}");
          for (const s of slides) history[s.theme] = { day, composition: s.composition ?? "print" };
          localStorage.setItem(historyKey, JSON.stringify(history));
        } catch { /* Style history is optional. */ }
        setStatus(ko ? "승인본을 저장했습니다. PNG 전체 받기와 주보 대조가 가능합니다." : "Approved project saved. Export PNGs or compare bulletin posters.");
        return;
      }
      if (all) save(pngZip(files), prefix + ".zip");
      else save(new Blob([files[0].data], { type: "image/png" }), prefix + "-" + files[0].name);
      setStatus(ko ? "다운로드를 요청했어요." : "Download requested.");
    } catch {
      setStatus(failure);
    } finally {
      canvas.width = 0;
      exporting.current = false;
      setBusy(false);
    }
  }

  return <div className={css.studio}>
    <div hidden ref={codes}>
      {slides.map((s,i) => s.url && <span key={i} data-qr={i}>
        <QRCodeSVG value={s.url} size={320} level="M" marginSize={4} />
      </span>)}
    </div>
    <div className={css.summary}>
      <strong>{day}　·　{ko ? "검수" : "Reviewed"} {checked} / {slides.length}</strong>
      <progress max={slides.length} value={checked} aria-label={ko ? "검수 진행률" : "Review progress"} />
      {!confirmed && <p>{ko ? "광고 확정 전입니다. 먼저 디자인과 문구를 준비하고 초안을 저장하세요." :
        "Design and save drafts now. Approval unlocks export."}</p>}
      {changes && <div role="status">
        <p>{ko ? "변경된 광고 " + changes.affected.length + "건" : changes.affected.length + " changed announcements"}
          {!!changes.unmatched && (ko ? " · 삭제 또는 연결되지 않은 이전 광고 " + changes.unmatched + "건" : " · " + changes.unmatched + " unmatched")}</p>
        <div className={css.actions}>{changes.affected.map(i=>
          <button key={i} type="button" className={ui.textAction} disabled={locked} onClick={()=>setPosition(i)}>
            {i+1}. {original[i].title}{slides[i].checked ? " ✓" : ""}
          </button>)}</div>
      </div>}
      {recovery}
    </div>
    <fieldset disabled={locked} className={css.controls}>
      <legend>{ko ? "슬라이드 편집" : "Edit slides"}</legend>
      <label className={css.wide + " " + css.check}>
        <input type="checkbox" checked={sanctuary} onChange={event => {
          setSanctuary(event.target.checked); setApproved(false);
          setSlides(deck => deck.map(s => ({ ...s, checked: false })));
          setStatus("");
        }} />
        {ko ? "큰 글씨로 보기 · 전체 슬라이드에 적용" : "Large text · All slides"}
      </label>
      <select aria-label={ko ? "광고 선택" : "Select announcement"} value={position}
        onChange={e => { setPosition(Number(e.target.value)); setStatus(""); }}>
        {slides.map((s,i) => <option key={i} value={i}>
          {i+1} / {slides.length} · {s.phase==="start" ? (ko?"시작":"Opening") : (ko?"예배 후":"Closing")} · {original[i].title}
          {s.checked ? " ✓" : " · "+t("slideCheck")}
        </option>)}
      </select>
      <div className={css.image}>
        <canvas ref={preview} tabIndex={-1} width={1920} height={1080} aria-label={current.title + " · " + current.body} role="img" />
        {fault && <p role="alert">{fault==="size" ? tooLong : failure}
          {fault==="load" && <button className={ui.textAction} type="button" onClick={() => setRetry(n=>n+1)}>{ko?"다시 시도":"Retry"}</button>}</p>}
      </div>
      <div className={css.wide}>
        {changes?.conflicts.includes(position) && !current.checked &&
          (current.title !== draft.title || current.body !== draft.body) &&
          <p role="status">{ko ? "직접 편집한 문구를 유지했어요. 최신 원문과 비교해 주세요." : "Your edited wording was kept. Compare it with the new source."}</p>}
        <div className={css.designs} role="group" aria-label={ko ? "디자인 시안" : "Design options"}>
          {styles.map((composition, i) => {
            const alt = { ...current, composition, photo: composition === "print" ? undefined : current.photo };
            return <button type="button" key={composition} aria-pressed={(current.composition ?? "print") === composition}
              onClick={() => edit({ composition, photo: alt.photo })}>
              <PosterPreview slide={alt} large={sanctuary} />
              <span>{i === 0 && (ko ? "추천 · " : "Pick · ")}{compositionLabels[composition][ko ? 0 : 1]}</span>
            </button>;
          })}
        </div>
        <button type="button" className={ui.textAction} aria-expanded={gallery} aria-controls="slide-gallery"
          onClick={() => setGallery(!gallery)}>
          {gallery ? (ko ? "디자인 목록 닫기" : "Close designs")
            : (ko ? "디자인 " + swatches.length + "종 둘러보기" : "Browse " + swatches.length + " designs")}
        </button>
        <div id="slide-gallery" hidden={!gallery}>
          {gallery && <div className={css.gallery} role="group" aria-label={t("slideTemplate")}>
            {swatches.map((theme, i) => <button key={theme} type="button"
              aria-pressed={current.theme === theme} onClick={() => {
                edit({ theme, composition: "print", photo: undefined });
                setGallery(false);
                preview.current?.focus({ preventScroll: true });
                preview.current?.scrollIntoView({ block: "center" });
              }}>
              <span aria-hidden style={{ backgroundPosition: (i % 4) * 100 / 3 + "% " + Math.floor(i / 4) * 100 / 3 + "%" }} />
              {menu[theme][ko ? 0 : 1]}
            </button>)}
          </div>}
        </div>
        <details className={css.source} key={position}>
          <summary>{summarized && current.body === draft.body
            ? (ko ? "자동 요약 · 광고 원문과 비교" : "Auto summary · Compare source copy")
            : (ko ? "광고 원문 보기" : "View source copy")}</summary>
          <strong>{source.title}</strong>
          <p>{source.body}</p>
        </details>
        {(current.body !== draft.body || current.title !== draft.title) &&
          <button type="button" className={ui.textAction}
            onClick={() => edit({ title: draft.title, body: draft.body })}>
            {ko ? "최신 광고 문구 적용" : "Apply latest copy"}
          </button>}
      </div>
      <label>{t("slideTemplate")}
        <select value={current.theme} onChange={e => edit({ theme: e.target.value as Theme, photo: undefined, composition: "print" })}>
          {Object.entries(menu).map(([key, names]) => <option key={key} value={key}>{names[ko ? 0 : 1]}</option>)}
        </select>
      </label>
      <label>{ko ? "화면 제목" : "Slide title"}
        <input value={current.title} maxLength={120} onChange={e => edit({ title: e.target.value })} />
      </label>
      <p className={css.wide}>{hints[current.theme][ko ? 0 : 1]}</p>
      <label className={css.wide}>{ko ? "화면 본문" : "Slide copy"}
        <textarea rows={3} maxLength={10000} value={current.body} onChange={e => edit({ body: e.target.value })} />
      </label>
      <div className={css.wide + " " + css.files}>
        <label>{ko ? "내 배경 사진 · JPG, PNG, WebP" : "Background · JPG, PNG, WebP"}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (file) void importFile(file, true);
          }} />
        </label>
        {current.photo && <button type="button" className={ui.textAction} onClick={() => edit({ photo: undefined })}>{ko ? "사진 제거" : "Remove photo"}</button>}
      </div>
      <div className={css.wide}>
        {current.url && <p>QR · {current.url}</p>}
        {!current.url && original[position].review && <p>{ko ? "QR은 짧은 HTTPS 링크가 있을 때만 표시됩니다." : "QR requires a short HTTPS URL."}</p>}
        <label className={css.check}>
          <input type="checkbox" disabled={!!fault} checked={current.checked} onChange={e => edit({ checked: e.target.checked })} />
          {ko ? "원문과 대조해 일정, 개인정보와 QR 표시 여부를 확인했습니다." : "I checked the schedule, personal details and QR against the source copy."}
        </label>
      </div>
      <div className={css.actions}>
        <button type="button" className={ui.textAction} onClick={() => edit({ ...original[position], composition: "print", photo: undefined })}>{ko ? "원문과 서식 복원" : "Reset slide"}</button>
        {confirmed && <button type="button" className={ui.compactAction} onClick={() => download(false)}>{ko ? "이 장 PNG" : "This PNG"}</button>}
        {position < slides.length-1 && <button type="button" className={ui.textAction} onClick={() => {
          setPosition(position + 1); setStatus("");
        }}>{ko ? "다음 광고 →" : "Next →"}</button>}
      </div>
    </fieldset>
    <div className={css.handoff}>
      <strong>{ko ? "작업 파일" : "Project file"}</strong>
      <p>{ko ? "문구와 사진이 포함됩니다. 운영팀 안에서만 보관하세요." : "Keep this file and its photos within the service team."}</p>
      <button type="button" className={ui.compactAction} disabled={locked} onClick={saveDraft}>
        {ko ? "이 기기에 초안 저장" : "Save draft to device"}
      </button>
      {confirmed && <>
      <strong>{ko ? "최종 승인 및 저장" : "Approve and save"}</strong>
      <p>{ko ? "승인하면 이 기기에 편집용 JSON을 저장합니다. 문구와 사진이 포함되므로 운영팀 안에서만 보관하세요." :
        "Approval saves an editable JSON project on this device. Keep its text and photos within the service team."}</p>
      <div className={css.actions}>
        <button type="button" className={ui.compactAction} disabled={locked} onClick={() => download(true, true)}>
          {approved ? (ko ? "승인본 다시 저장" : "Save again") : (ko ? "최종 승인 · 저장" : "Approve and save")}
        </button>
        <button type="button" className={ui.action} disabled={locked} onClick={() => download(true)}>{!approved && (ko ? "검토용 · " : "Proof · ")}{t("slideZip")}</button>
      </div>
      </>}
      <details className={css.source}>
        <summary>{ko ? "저장한 프로젝트 열기" : "Open saved project"}</summary>
        <p>{ko ? "현재 작업을 교체합니다. 같은 주일의 이전 작업은 예배 순서 구분과 제목이 일치하는 광고에 연결됩니다. 구형 파일은 같은 버전에서만 열립니다." : "Replaces current edits. Earlier projects for this Sunday match by section and title. Legacy files require the same revision."}</p>
        <input disabled={locked} type="file" aria-label={ko ? "프로젝트 파일" : "Project file"} accept=".json" onChange={event => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (file) void importFile(file, false);
        }} />
      </details>
      {confirmed && teamArchive && <TeamArchive key={revision} day={day} revision={revision} approved={approved} disabled={locked}
        onBusy={setBusy} onStatus={setStatus} onOpen={file => importFile(file, false)}
        serialize={() => projectFile(day, revision, slides, sanctuary)} />}
      <p role="status">{status}</p>
    </div>
    {confirmed && approved && <PosterStage day={day} revision={revision} slides={slides} busy={staging} onBusy={setStaging} disabled={busy} />}
  </div>;
}
