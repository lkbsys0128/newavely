"use client";

import media from "@/components/media-image.module.css";
import "./slide-fonts.module.css";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { EditorCloseButton } from "@/components/editor-close-button";
import { QRCodeSVG } from "qrcode.react";
import { useVideoSlides } from "./video-slides";
import { CoverTools } from "./cover-tools";
import { WeeklyBoard } from "./weekly-board";
import type { Plan } from "./design-ideas";
import { DesignChooser } from "./design-chooser";
import { coverFrame, type Scene } from "./layer-cover";
import { ArtPicker } from "./art-picker";
import { ArtworkProof } from "./artwork-proof";
import { artNumber, getArt } from "./art-catalog";
import { useLanguage } from "@/components/language-provider";
import type { SlideProps } from "./approved-slides";
import { openWorkingFile, updateSlides, workingFile } from "./slide-reconcile";
import { checkSlideApproval, readSlideSource } from "./slide-action";
import { prepareSlides, screenSlide, themes, type Slide, type Theme } from "./slide-design";
import { CopyAssist, Handles, MiriTools, TypeTools } from "./studio-tools";
import type { Layer } from "./free-layout";
import { render, photoBackground, importFinished, fitCopy } from "./studio-render";
import { finishedPngErrorMessage } from "./finished-png";
import { isEdition } from "./slide-series";
import { choices, compositions, compositionLabels } from "./slide-variants";
import { changeSlide, projectFile } from "./studio-project";
import { PosterPreview } from "./poster-preview";
import { PosterStage } from "./poster-stage";
import { SlideLibrary } from "./slide-library";
import { PersonalDraft } from "./personal-draft";
import { archiveFinal, keepArtwork } from "./archive-transfer";
import { TeamArchive } from "./team-archive";
import { posterNames } from "./slide-posters";
import { summarizeSlide } from "./slide-summary";
import { storedZip } from "@/lib/stored-zip";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";
import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";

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

function prepareEdition(rows: SlideProps["rows"], day: string, revision: number, demo: SlideProps["demo"] = false, replay?:SlideProps["replay"]) {
  const original = prepareSlides(rows, day).map((s,i)=>replay?.[i]?{...s,theme:replay[i].theme}:s);
  const orders = original.map(s => recommended(day, s.theme));
  const drafts: Slide[] = original.map(screenSlide).map(summarizeSlide)
    .map((s, i) => {
      if (demo === "layers") {
        const scenes: Scene[] = ["lake","dove","friends"];
        return { ...s, composition:"print", artId:[107,108,102][i], frame:coverFrame(scenes[i] ?? "friends",!!s.url) };
      }
      const demoArt = demo && demo!=="weekly" && getArt((demo === "abstract" ? [113,145,102] : [54,37,49])[i]);
      return demoArt ? { ...s, theme:demoArt.theme, artId:demoArt.id, composition:"print" }
        : { ...s, composition: orders[i][0] };
    });
  return { original, drafts, orders, revision };
}

export default function SlideStudio({ demo, replay, idea, day, revision, rows, teamArchive, sampleArchive, confirmed, refreshing }: SlideProps) {
  const { t, locale } = useLanguage();
  const ko = locale === "ko";
  const [edition, setEdition] = useState(() => prepareEdition(rows, day, revision, demo, replay));
  const { original, drafts, orders } = edition;
  const [slides, setSlides] = useState<Slide[]>(() => demo==="ideas" && idea ? [idea.slide] : drafts);
  const [changes, setChanges] = useState<{ affected: number[]; conflicts: number[]; unmatched: number }>();
  const [backups, setBackups] = useState<{revision:number;file:string}[]>([]);
  const [savedWork, setSavedWork] = useState({slides, large:false, revision, kind:"initial" as "initial"|"local"|"team"|"opened"|"auto"});
  const [downloaded, setDownloaded] = useState<{slides:Slide[];large:boolean;revision:number}>();
  const [archived, setArchived] = useState<{slides:Slide[];large:boolean;revision:number}>();
  const [artError,setArtError] = useState(false);
  const [approved, setApproved] = useState(false);
  const [staging, setStaging] = useState(false);
  const checked = slides.filter(s => s.checked).length;
  const [sanctuary, setSanctuary] = useState(false);
  const [tool,setTool] = useState<"copy"|"type"|"design"|"miri">(demo && !sampleArchive ? "design" : "copy");
  const [layer,choose] = useState<Layer>("title");
  const [plans,setPlans]=useState<Record<number,Plan>>({});
  const [batchUndo,setBatchUndo]=useState<{before:Slide[];after:Slide[]}>();
  const [undo,setUndo] = useState<{index:number;slide:Slide}>();
  const [position, setPosition] = useState(0);
  const [enlarged,setEnlarged] = useState(false);
  const picker = useRef<HTMLDialogElement>(null);
  const enlargeDialog=useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [painted, setPainted] = useState<{ slide: Slide; position: number; sanctuary: boolean }>();
  const [retry, setRetry] = useState(0);
  const [fault, setFault] = useState<"size" | "load" | "">("");
  const preview = useRef<HTMLCanvasElement>(null);
  const codes = useRef<HTMLDivElement>(null);
  const exporting = useRef(false);
  const uploadingPng = useRef(false);
  const videoAbort = useRef<AbortController | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoStatus, setVideoStatus] = useState("");
  useEffect(() => () => videoAbort.current?.abort(), []);
  // The export section only exists after the lazy studio has mounted.
  useEffect(() => {
    if (demo) return;
    const id = window.location.hash.slice(1);
    if (id !== "slide-export" && id !== "pre-service-video-heading") return;
    const frame = window.requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [demo]);
  // Keep the working deck across saves on this page. Wait for in-flight file
  // operations before switching editions so late results cannot replace it.
  if (edition.revision !== revision && !busy && !staging) {
    const next = prepareEdition(rows, day, revision, demo, replay);
    const { slides: merged, ...diff } = updateSlides(edition, slides, next, changes);
    if (diff.unmatched) setBackups(previous => [...previous, {revision:edition.revision,file:workingFile(day, edition.revision, edition, slides, sanctuary)}]);
    setChanges(diff);
    setEdition(next);
    setPlans({});
    setBatchUndo(undefined);
    setUndo(undefined);
    setSlides(merged);
    setDownloaded(undefined);
    setPosition(diff.affected[0] ?? 0);
    setApproved(false);
    setVideoStatus("");
    setFault("");
    setStatus("");
  }
  const locked = refreshing || busy || staging || revision !== edition.revision;
  const video = useVideoSlides({ slides, sanctuary, codes }, day + "/" + revision, locked, () => setVideoStatus(""));
  const changed = (value: {slides:Slide[];large:boolean;revision:number}) =>
    value.slides !== slides || value.large !== sanctuary || value.revision !== revision;
  const localRequested = !!downloaded && !changed(downloaded);
  const dirty = changed(savedWork) || backups.length > 0;
  const teamCurrent = !!archived && !changed(archived);
  const localLinks = slides.some(slide=>!!slide.miri);
  const leaveMessage = ko
    ? "저장하지 않은 광고 디자인이 있습니다. 취소하면 계속 편집하거나 작업 파일을 받을 수 있습니다. 나갈까요?"
    : "There is unsaved slide work. Cancel to continue editing or download a project file. Leave without saving?";
  useUnsavedDraftGuard(dirty || busy || staging, leaveMessage);
  function markSaved(kind: "local"|"team"|"opened", deck = slides, large = sanctuary) {
    setSavedWork({slides:deck,large,revision,kind});
    setDownloaded(undefined);
  }
  function teamSaved() {
    setArchived({slides,large:sanctuary,revision});
    // Team archives intentionally exclude working Miri URLs. Do not mark
    // those as backed up unless the member confirms a local project file.
    if (!localLinks) markSaved("team");
  }
  const current = slides[position];
  const source = original[position];
  const draft = drafts[position];
  const menu = current && ((!current.url && !sanctuary) || (current.composition && current.composition !== "print")) ? posterNames : themes;
  const art = getArt(current?.artId);
  const styles = current && (art || current.theme !== original[position].theme) ? compositions : orders[position];
  const panel = current?.finished ? "miri" : tool;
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

    render(buffer, current, sanctuary, codes.current?.querySelector<SVGSVGElement>('[data-qr="'+position+'"] svg'), true)
      .then(ok => {
        if (stale) return;
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0,0,1920,1080);
        ctx?.drawImage(buffer, 0, 0);
        setPainted({ slide: current, position, sanctuary });
        setFault(ok ? "" : "size");
      })
      .catch(() => { if (!stale) {canvas.getContext("2d")?.clearRect(0,0,1920,1080);setFault("load");} })
      // Keep only the painted preview, even if this render was superseded.
      .finally(() => { buffer.width = buffer.height = 0; });
    return () => { stale = true; };
  }, [current, position, retry, sanctuary]);

  const recovery = backups.map(({revision: priorRevision, file}) => <div key={priorRevision} className={css.actions}>
    <button type="button" className={ui.textAction} onClick={() =>
      save(new Blob([file], {type:"application/json"}), "Newave-"+day+"-r"+priorRevision+"-previous.json")}>
      {ko ? "변경 전 작업 파일 받기" : "Download previous work"} · r{priorRevision}
    </button>
    <button type="button" className={ui.textAction} onClick={()=>{
      if (window.confirm(ko ? "이전 작업 파일을 보관했거나 더 이상 필요 없나요?" : "Have you saved the previous project, or no longer need it?"))
        setBackups(previous=>previous.filter(item=>item.revision!==priorRevision));
    }}>{ko ? "확인" : "Confirm"}</button>
  </div>);

  if (!current) return <><p>{ko ? "시작·예배 후 광고를 한 건 이상 저장해 주세요." : "Save an opening or closing announcement to begin."}</p>{recovery}</>;

  async function saveDraft() {
    setBusy(true);
    try {
      const latest = await readSlideSource(day);
      if (!latest) { setStatus(t("slideDenied")); return; }
      const file = new Blob([workingFile(day, revision, edition, slides, sanctuary)], { type:"application/json" });
      if (file.size > 32000000) { setStatus(ko ? "사진을 줄여 32MB 이내로 저장하세요." : "Reduce photos to stay under 32 MB."); return; }
      save(file, "Newave-"+day+"-r"+revision+"-draft.json");
      setDownloaded({slides,large:sanctuary,revision});
      setStatus(latest.revision !== revision ? t("slideChanged") : ko ? "초안 파일 다운로드를 요청했습니다. 저장 여부를 확인해 주세요." : "Draft download requested. Check that the file was saved.");
    } catch {setStatus(failure);}
    finally {setBusy(false);}
  }

  function edit(patch: Partial<Slide>) {
    if (patch.checked === undefined) setUndo({index:position,slide:current});
    setStatus("");
    setApproved(false);
    setSlides(previous => previous.map((slide,i) => i === position ? changeSlide(slide, patch, drafts[i]) : slide));
  }

  async function autoFit() {
    setBusy(true);
    try {
      const frame = await fitCopy(current,sanctuary);
      if (frame) { edit({frame}); setTool("type"); }
      else setStatus(ko?"문구를 더 줄이거나 두 영역 사이 간격을 늘려 주세요.":"Shorten the copy or move the blocks further apart.");
    } catch {setStatus(failure);}
    finally {setBusy(false);}
  }

  function remember(slide: Slide) {
    if (!teamArchive || demo) return;
    setArtError(false);
    void keepArtwork(day,revision,teamArchive,slide).catch(()=>setArtError(true));
  }

  async function uploadFinished(file:File) {
    if (locked || uploadingPng.current) return;
    uploadingPng.current = true;
    setBusy(true);
    setStatus(ko ? "PNG를 예배용 해상도로 맞추는 중이에요." : "Optimizing PNG for the screen…");
    try {
      const finished = await importFinished(file);
      edit({finished});
      remember({...current, finished});
      setStatus(ko?"1920 × 1080 PNG를 넣었습니다. 일정과 QR을 직접 확인해 주세요.":"1920 × 1080 PNG added. Verify all details and QR codes.");
    } catch (error) {setStatus(finishedPngErrorMessage(error, ko));}
    finally {uploadingPng.current = false; setBusy(false);}
  }

  async function importFile(file: File, photo: boolean, confirmedReplace = false) {
    if (!photo && !confirmedReplace && dirty && !window.confirm(ko
      ? "저장하지 않은 현재 작업을 선택한 파일로 교체할까요?" : "Replace unsaved work with the selected file?")) return;
    setBusy(true);
    try {
      if (photo) {
        const patch: Partial<Slide> = { artId:undefined, photo: await photoBackground(file), composition: current.composition === "paper" ? "paper" : "arch" };
        edit(patch);
        remember({...current,...patch});
      } else {
        if (file.size > 32000000) throw Error("size");
        const raw = await file.text();
        const project = openWorkingFile(raw, day, revision, edition);
        const importedRevision = JSON.parse(raw).revision;
        const latest = await readSlideSource(day);
        if (latest?.revision !== revision) { setStatus(t("slideChanged")); return; }
        setChanges({ affected: project.slides.map((_,i)=>i), conflicts: project.conflicts, unmatched: project.unmatched });
        setUndo(undefined);setSlides(project.slides); setSanctuary(project.large); setApproved(false); setPosition(0);
        markSaved("opened",project.slides,project.large);
        // A reconciled older file has changes that are not yet in a current-revision file.
        if (project.unmatched || project.conflicts.length || importedRevision !== revision)
          setSavedWork(previous=>({...previous,revision:0}));
        setStatus(ko ? "저장본을 열었습니다. 출력 전 내용을 확인하세요." : "Project loaded. Review before export.");
        return true;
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
        if (!slide.finished && (slide.frame ? !(slide.title.trim() || slide.body.trim()) : !slide.title.trim() || !slide.body.trim())) {
          setPosition(i);
          setStatus(ko ? "화면 제목과 본문을 입력해 주세요." : "Enter a slide title and copy.");
          return;
        }
        if ((approve || slide.review || slide.finished || slide.frame) && !slide.checked) {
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
        setDownloaded({slides,large:sanctuary,revision});
        setApproved(true);
        setVideoStatus("");
        try {
          const history = JSON.parse(localStorage.getItem(historyKey) ?? "{}");
          for (const s of slides) history[s.theme] = { day, composition: s.composition ?? "print" };
          localStorage.setItem(historyKey, JSON.stringify(history));
        } catch { /* Style history is optional. */ }
        if (teamArchive && !teamCurrent) {
          setStatus(ko?"승인본을 팀 보관함에 저장 중…":"Archiving approved slides…");
          try {
            const result = await archiveFinal(day,revision,projectFile(day,revision,slides,sanctuary));
            if (result.status !== "ok") throw Error("archive");
            teamSaved();
            setStatus(ko?"승인본 다운로드 요청 · 팀 보관 완료":"Download requested · Team copy saved");
          } catch {
            setStatus(ko?"다운로드를 요청했지만 팀 저장을 확인하지 못했습니다. 팀 보관함에서 확인 후 다시 저장하세요.":"Download requested. Check the team archive and retry saving if needed.");
          }
          return;
        }
        setStatus(ko ? "검수 완료 · 승인본 파일 다운로드를 요청했습니다. PNG 전체 받기와 주보 대조가 가능합니다." : "Review complete. Approved file download requested. Export PNGs or compare bulletin posters.");
        return;
      }
      if (all) save(storedZip(files), prefix + ".zip");
      else save(new Blob([files[0].data], { type: "image/png" }), prefix + "-" + files[0].name);
      setStatus(ko ? "다운로드를 요청했어요." : "Download requested.");
    } catch {
      setStatus(failure);
    } finally {
      canvas.width = canvas.height = 0;
      exporting.current = false;
      setBusy(false);
    }
  }

  async function downloadVideo() {
    if (demo || !confirmed || !approved || locked || exporting.current ||
        !slides.length || !video.ready || slides.some(slide => !slide.checked)) return;
    exporting.current = true;
    setBusy(true);
    setVideoProgress(0);
    setVideoStatus("");
    const controller = new AbortController();
    videoAbort.current = controller;
    const mount = preview.current;
    try {
      const first = await checkSlideApproval(day, revision);
      if (first !== "ok") {
        setVideoStatus(t(first === "changed" ? "slideChanged" : "slideDenied"));
        return;
      }
      if (controller.signal.aborted || !mount?.isConnected) return;
      // Dynamic import: no encoder/mux code on ordinary studio visits.
      const { makePreServiceVideo } = await import("./pre-service-video");
      const file = await makePreServiceVideo({
        ...video.options, signal: controller.signal, progress: setVideoProgress,
      });
      if (controller.signal.aborted || !mount?.isConnected) return;
      // A long local render cannot export a changed or revoked approval.
      const latest = await checkSlideApproval(day, revision);
      if (latest !== "ok") {
        setVideoStatus(t(latest === "changed" ? "slideChanged" : "slideDenied"));
        return;
      }
      if (controller.signal.aborted || !mount?.isConnected) return;
      save(file, "Newave-" + day + "-r" + revision + "-pre-service-10min.mp4");
      setVideoStatus(t("preServiceReady"));
    } catch (error) {
      setVideoStatus(t(controller.signal.aborted ? "preServiceCancelled" :
        error instanceof Error && error.message === "unsupported" ? "preServiceUnsupported" : "preServiceFailed"));
    } finally {
      if (controller.signal.aborted && mount?.isConnected) setVideoStatus(t("preServiceCancelled"));
      videoAbort.current = null;
      setVideoProgress(null);
      exporting.current = false;
      setBusy(false);
    }
  }

  const selectLabel = ko ? "광고 선택" : "Select announcement";
  const reviewedLabel = ko ? "검토 완료" : "Reviewed";
  const phaseLabel = (slide: Slide) => slide.phase === "start"
    ? (ko ? "시작" : "Opening") : (ko ? "예배 후" : "Closing");
  const slideOptions = slides.map((slide, i) => (
    <button key={i} type="button" aria-pressed={i === position} onClick={() => {
      setPosition(i);
      setStatus("");
      picker.current?.close();
    }}>
      <span>
        <small>{i + 1} · {phaseLabel(slide)}</small>
        {original[i].title}
      </span>
      {slide.checked && <Check size={18} role="img" aria-label={reviewedLabel} />}
    </button>
  ));

  return <div className={css.studio} data-slide-workspace data-pwa-managed data-pwa-blocked={dirty || busy || staging}>
    <div hidden ref={codes}>
      {slides.map((s,i) => s.url && <span key={i} data-qr={i}>
        <QRCodeSVG value={s.url} size={320} level="M" marginSize={4} />
      </span>)}
    </div>
    {(!demo || demo==="weekly" || demo===true) && slides.length>0 && <WeeklyBoard key={[day,revision,confirmed].join("-")}
      day={day} revision={revision} confirmed={confirmed} demo={!!demo} locked={locked} large={sanctuary}
      slides={slides} original={original} drafts={drafts} plans={plans} replay={replay?.map(item=>item.plan)}
      validate={async (candidate,i)=>{
        const buffer=document.createElement("canvas");
        buffer.width=960;buffer.height=540;
        try {
          return await render(buffer,candidate,sanctuary,codes.current?.querySelector<SVGSVGElement>('[data-qr="'+i+'"] svg'),false,"light");
        } finally { buffer.width = buffer.height = 0; }
      }}
      apply={next=>{
        setBatchUndo({before:slides,after:next});
        setSlides(current=>current===slides?next:current);
        setPosition(Math.max(0,next.findIndex((s,i)=>s!==slides[i])));
        setUndo(undefined);setApproved(false);setStatus("");
      }}
      undo={batchUndo?.after===slides?()=>{
        setSlides(batchUndo.before);setBatchUndo(undefined);setApproved(false);setStatus("");
      }:undefined}/>}
    <div className={css.summary}>
      <strong>{day}　·　{ko ? "검수" : "Reviewed"} {checked} / {slides.length}</strong>
      <progress max={slides.length} value={checked} aria-label={ko ? "검수 진행률" : "Review progress"} />
      {!confirmed && !demo && <p>{ko ? "광고 확정 전입니다. 먼저 디자인과 문구를 준비하고 초안을 저장하세요." :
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
      {teamArchive && !demo && <PersonalDraft key={revision} day={day} revision={revision} owner={teamArchive}
        slides={slides} large={sanctuary} edition={edition} locked={locked} unsaved={changed(savedWork)}
        onSaved={(deck,large)=>setSavedWork(old=>old.slides===deck && old.large===large ? old : {slides:deck,large,revision,kind:"auto"})}
        onOpen={file=>importFile(file,false)}/>}
      <p role="status" className={ui.feedback}>{localRequested
        ? (ko ? "파일 다운로드 요청됨 · 실제 파일 저장 여부를 확인하세요." : "File download requested · Check that the file was saved.")
        : teamCurrent && localLinks && dirty
          ? (ko ? "팀 보관함에 저장됨 · 미리캔버스 작업 링크는 초안 파일로 별도 보관하세요." : "Saved to team archive · Keep Miri working links in a separate draft file.")
        : dirty ? (ko ? "저장하지 않은 작업이 있습니다." : "Unsaved work")
        : teamCurrent || savedWork.kind === "team" ? (ko ? "팀 보관함에 저장됨 · 주보 미게시" : "Saved to team archive · Not published")
        : savedWork.kind === "auto" ? (ko ? "내 초안 저장 완료" : "Private draft saved")
        : savedWork.kind === "local" ? (ko ? "이 기기의 작업 파일 저장 확인됨" : "Local project file confirmed")
        : savedWork.kind === "opened" ? (ko ? "저장된 프로젝트를 열었습니다." : "Saved project opened")
        : (ko ? "광고 원문에서 작업을 시작했습니다." : "Working from saved announcements")}</p>
    </div>
    <fieldset disabled={locked} className={css.controls}>
      <legend>{ko ? "슬라이드 편집" : "Edit slides"}</legend>
      <div className={css.slidePicker}>
        <button type="button" className={css.slideTrigger} aria-haspopup="dialog" onClick={() => {
          picker.current?.showModal();
          picker.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        }}>
          <span>
            <small><span className={css.srOnly}>{selectLabel} · </span>{position + 1} / {slides.length} · {phaseLabel(current)}</small>
            {source.title}
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        <div className={css.slideSummary} role="status">
          <strong>{current.checked ? reviewedLabel : t("slideCheck")}</strong>
          <span className={css.srOnly}>{source.title}</span>
        </div>
        <dialog ref={picker} className={css.slideDialog} aria-label={selectLabel}>
          <div className={css.dialogHeading}>
            <strong>{selectLabel}</strong>
            <EditorCloseButton onClick={() => picker.current?.close()} />
          </div>
          <div className={css.slideList}>{slideOptions}</div>
        </dialog>
        <nav className={css.slideList} aria-label={t("uiStudioSlideList")}>{slideOptions}</nav>
      </div>
      <div className={css.preview}>
        <div className={css.image + " " + media.surface} data-media={fault === "load" ? "failed" : painted?.position === position ? "ready" : "pending"}>
          <canvas className={media.reveal} ref={preview} tabIndex={-1} width={1920} height={1080}
            aria-label={current.finished ? source.title+" · PNG" : [current.frame?.cover?.text,current.title,current.body].filter(Boolean).join(" · ")} role="img" />
          {panel==="type" && !current.finished && <Handles slide={current} edit={edit} layer={layer} choose={choose}/>}
        </div>
        <div className={css.archiveRow}>
          <SlideLibrary key={revision+"-"+position} day={day} revision={revision} owner={demo?undefined:teamArchive}
            sample={demo ? sampleArchive : undefined}
            current={current} large={sanctuary} locked={locked} onApply={next=>{
              setUndo({index:position,slide:current});
              setSlides(slides.map((s,i)=>i===position?next:s));
              setApproved(false);setStatus("");setTool(next.finished?"miri":"copy");remember(next);
            }}/>
          {artError && <small role="alert">{ko?"개인 보관 실패":"Not archived"}</small>}
          {artError && <button type="button" className={ui.textAction} onClick={()=>remember(current)}>{ko?"이 장 다시 보관":"Retry"}</button>}
        </div>
        {fault && <div className={css.alert} role="alert">
          {fault==="size" ? (ko?"비어 있거나 넘치는 문구는 표시되지 않아요. 내용을 확인하거나 글자 자동 맞춤을 눌러 주세요.":
            "Empty or oversized text is hidden. Check the copy or use Auto-fit.") : failure}
          {fault==="load" && <button type="button" className={ui.textAction} onClick={()=>setRetry(n=>n+1)}>{ko?"다시 시도":"Retry"}</button>}
        </div>}
        <div className={css.actions}>
          <button type="button" className={ui.textAction} disabled={!!fault || painted?.slide !== current || painted.sanctuary !== sanctuary} onClick={()=>{
            const source=preview.current;
            if(!source)return;
            setEnlarged(true);
            requestAnimationFrame(()=>{
              const modal=enlargeDialog.current;
              const canvas=modal?.querySelector("canvas");
              if(canvas){canvas.getContext("2d")?.drawImage(source,0,0);modal?.showModal();}
            });
          }}>{t("uiStudioPreview")}</button>
          <span>{current.finished?"PNG":current.frame?.cover?t("layerHead"):current.frame?ko?"자유 배치":"Free layout":art ? artNumber(art.id)+" · "+(ko ? art.name : art.caption) : menu[current.theme][ko?0:1]}</span>
          {demo && !current.frame?.cover && art && art.id <= 84 && !current.finished && !current.photo &&
            <ArtworkProof key={position+"-"+art.id} slide={current} sanctuary={sanctuary} ko={ko} />}
          {undo?.index===position && <button type="button" className={ui.textAction} onClick={()=>{
            setApproved(false);setUndo(undefined);setStatus("");
            setSlides(slides.map((s,i)=>i===position?{...undo.slide,checked:false}:s));
          }}>{ko?"한 단계 취소":"Undo"}</button>}
          {!current.finished && <button type="button" className={ui.textAction} onClick={autoFit}>{ko?"글자 자동 맞춤":"Auto-fit"}</button>}
        </div>
      </div>
      <dialog ref={enlargeDialog} className={css.enlargedPreview} aria-label={t("uiStudioPreview")} onClose={()=>setEnlarged(false)}>
        <button type="button" className={ui.textAction} onClick={()=>enlargeDialog.current?.close()}>{t("uiStudioPreviewClose")}</button>
        {enlarged && <canvas width={1920} height={1080} role="img" aria-label={current.title} />}
      </dialog>
      {status && <p role="status" className={css.wide}>{status}</p>}
      {changes?.conflicts.includes(position) && !current.checked &&
        <p className={css.wide} role="status">{ko?"수정한 문구를 유지했어요. 바뀐 광고와 비교하세요.":"Your edits were kept. Compare the latest copy."}</p>}
      <div className={css.wide + " " + css.switcher} role="group" aria-label={ko?"편집 도구":"Tools"}>
        {(["copy","type","design","miri"] as const).map((id,i)=><button type="button" key={id}
          disabled={!!current.finished && id!=="miri"} aria-pressed={panel===id} onClick={()=>setTool(id)}>
          {sampleArchive && id === "copy" ? (ko ? "문구" : "Copy")
            : (ko?["문구·AI","서체·배치","디자인","미리캔버스"]:["Copy · AI","Type","Design","MiriCanvas"])[i]}
        </button>)}
      </div>
      {panel==="copy" && <div className={css.tool}>
      <label>{ko ? "화면 제목" : "Slide title"}
        <textarea rows={2} value={current.title} maxLength={120} onChange={e => edit({ title: e.target.value })} />
      </label>
      {!current.frame && !art && <p className={css.wide}>{hints[current.theme][ko ? 0 : 1]}</p>}
      <label className={css.wide}>{ko ? "화면 본문" : "Slide copy"}
        <textarea rows={4} maxLength={10000} value={current.body} onChange={e => edit({ body: e.target.value })} />
      </label>
        {(current.body !== draft.body || current.title !== draft.title) &&
          <button type="button" className={ui.textAction}
            onClick={() => edit({ title: draft.title, body: draft.body })}>
            {ko ? "최신 광고 문구 적용" : "Apply latest copy"}
          </button>}
        {!sampleArchive && <CopyAssist key={day+"-"+revision+"-"+position} day={day} revision={revision} position={position}
          confirmed={confirmed} source={source} slide={current} edit={edit} large={sanctuary}/>}
      </div>}
      {panel==="type" && <TypeTools slide={current} edit={edit} large={sanctuary} layer={layer} choose={choose}/>}
      {panel==="design" && <div className={css.tool}>
        <DesignChooser remember={plan=>setPlans(prev=>({...prev,[position]:plan}))} key={[day,revision,position,confirmed,sanctuary].join("-")} slide={current} theme={idea?.theme ?? source.theme} initial={idea?.plan} day={day}
          revision={revision} index={position} large={sanctuary} live={!demo && confirmed} edit={edit}/>
        <CoverTools slide={current} edit={edit}/>
        {!current.frame?.cover && <>
        {current.frame && <small>{ko?"새 서식을 고르면 자유 배치가 기본 배치로 바뀝니다.":"Choosing a template resets custom text placement."}</small>}
        <div className={css.designs} role="group" aria-label={ko ? "디자인 시안" : "Design options"}>
          {styles.map((composition, i) => {
            const alt = { ...current, frame:undefined, composition, photo: composition === "print" ? undefined : current.photo };
            return <button type="button" key={composition} aria-pressed={(current.composition ?? "print") === composition}
              onClick={() => edit({ composition, photo: alt.photo, frame:undefined })}>
              <PosterPreview slide={alt} large={sanctuary} />
              <span>{i === 0 && (ko ? "추천 · " : "Pick · ")}{compositionLabels[composition][ko ? 0 : 1]}</span>
            </button>;
          })}
        </div>
        <ArtPicker key={position} ko={ko} selected={current.artId} choose={design => {
          edit({ theme:design.theme, artId:design.id, composition:"print", photo:undefined, frame:undefined });
        }} seePreview={()=>{
          preview.current?.focus({preventScroll:true});
          preview.current?.scrollIntoView({block:"center"});
        }}/>
        </>}
      <div className={css.files}>
        <label>{ko ? "내 배경 사진 · JPG, PNG, WebP" : "Background · JPG, PNG, WebP"}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (file) void importFile(file, true);
          }} />
        </label>
        {current.photo && <button type="button" className={ui.textAction} onClick={() => edit({ photo: undefined })}>{ko ? "사진 제거" : "Remove photo"}</button>}
      </div>
      {!current.frame?.cover && <label className={css.wide + " " + css.check}>
        <input type="checkbox" checked={sanctuary} onChange={event => {
          setSanctuary(event.target.checked); setApproved(false);
          setSlides(deck => deck.map(s => s.frame || s.finished ? s : ({ ...s, checked: false })));
          setStatus("");
        }} />
        {ko ? "모든 기본 서식의 글자 확대 · 자유 배치와 PNG 제외" : "Enlarge all template text · Excludes free layouts and PNGs"}
      </label>}
      </div>}
      {panel==="miri" && <MiriTools key={revision+"-"+position+"-"+current.miri} slide={current} edit={edit} upload={uploadFinished}/>}
      <div className={css.wide}>
        <details className={css.source} key={position}>
          <summary>{summarized && current.body === draft.body
            ? (ko ? "자동 요약 · 광고 원문과 비교" : "Auto summary · Compare source copy")
            : (ko ? "광고 원문 보기" : "View source copy")}</summary>
          <strong>{source.title}</strong>
          <p>{source.body}</p>
        </details>
      </div>
      <div className={css.wide}>
        {current.finished && <p>{ko?"원문이 바뀌면 PNG를 직접 다시 확인하고 교체하세요.":"Check and replace the PNG when the source changes."}</p>}
        {!current.finished && current.url && <p>QR · {current.url}</p>}
        {!current.finished && !current.url && original[position].review && <p>{ko ? "QR은 짧은 HTTPS 링크가 있을 때만 표시됩니다." : "QR requires a short HTTPS URL."}</p>}
        <label className={css.check}>
          <input type="checkbox" disabled={!!fault} checked={current.checked} onChange={e => edit({ checked: e.target.checked })} />
          {ko ? "원문과 대조해 일정, 개인정보와 QR 표시 여부를 확인했습니다." : "I checked the schedule, personal details and QR against the source copy."}
        </label>
      </div>
      <div className={css.actions}>
        {!current.finished && <button type="button" className={ui.textAction} onClick={() => edit({ ...draft, artId:draft.artId, frame:undefined, photo:undefined })}>
          {ko ? "이 장 초기화" : "Reset slide"}</button>}
        {confirmed && <button type="button" className={ui.compactAction} onClick={() => download(false)}>{ko ? "이 장 PNG" : "This PNG"}</button>}
        {position < slides.length-1 && <button type="button" className={ui.textAction} onClick={() => {
          setPosition(position + 1); setStatus("");
        }}>{ko ? "다음 광고 →" : "Next →"}</button>}
      </div>
    </fieldset>
    {!demo && <div id="slide-export" className={css.handoff}>
      <strong>{ko ? "저장 및 내보내기" : "Save and export"}</strong>
      <p>{ko ? "문구와 사진이 포함됩니다. 운영팀 안에서만 보관하세요. 파일을 다시 열면 검수는 다시 진행합니다." : "Keep this file and its photos within the service team. Review is required again when reopening."}</p>
      <button type="button" className={ui.compactAction} disabled={locked} onClick={saveDraft}>
        {ko ? "초안 파일 다운로드" : "Download draft file"}
      </button>
      {confirmed && <>

      {teamArchive ? <p>{ko?"최종 검수 시 문구와 사진을 팀 보관함에 자동 저장합니다. 주보에 게시되지는 않습니다.":"Final review archives copy and photos for the team without publishing."}</p>
        : <p>{ko ? "모든 장을 검수하면 승인본 파일을 다운로드할 수 있어요. 팀 보관함 저장이나 주보 게시는 별도입니다." :
        "Review every slide to download the approved file. Team archiving and bulletin publishing are separate."}</p>}
      <div className={css.actions}>
        <button type="button" className={ui.compactAction} disabled={locked} onClick={() => download(true, true)}>
          {approved ? (ko ? "승인본 다시 받기" : "Download again") : (ko ? "최종 검수 · 승인본 받기" : "Review & download approved file")}
        </button>
        <button type="button" className={ui.action} disabled={locked} onClick={() => download(true)}>{!approved && (ko ? "검토용 · " : "Proof · ")}{t("slideZip")}</button>
      </div>
      <section className={css.videoExport} aria-labelledby="pre-service-video-heading">
        <h3 id="pre-service-video-heading">{t("preServiceTitle")}</h3>
        <p>{t("preServiceDetails")}</p>
        <p>{t("preServiceHint")}</p>
        {video.editor}
        {!approved && <p>{t("preServiceReview")}</p>}
        {slides.length > 60 && <p role="alert">{t("preServiceLimit")}</p>}
        <div className={css.actions}>
          <button type="button" className={ui.action} disabled={locked || !approved || checked !== slides.length || !video.ready}
            onClick={downloadVideo}>{t("preServiceGenerate")}</button>
          {videoProgress !== null && <button type="button" className={ui.compactAction}
            onClick={() => videoAbort.current?.abort()}>{t("preServiceCancel")}</button>}
        </div>
        {videoProgress !== null && <div className={css.videoProgress}>
          <span>{t("preServiceProgress")} · {videoProgress}%</span>
          <progress max={100} value={videoProgress} aria-label={t("preServiceProgress")} />
        </div>}
        {approved && videoStatus && <p role="status">{videoStatus}</p>}
      </section>
      </>}
      {localRequested && <div>
        <p role="status">{ko ? "다운로드 폴더에서 파일을 확인하세요. 확인 전까지 작업을 보호합니다." : "Check the file in Downloads. Your work stays protected until you confirm."}</p>
        <button type="button" className={ui.compactAction} disabled={locked} onClick={()=>markSaved("local")}>
          {ko ? "다운로드 파일 저장 확인" : "Confirm file saved"}
        </button>
      </div>}
      <details className={css.source}>
        <summary>{ko ? "저장한 프로젝트 열기" : "Open saved project"}</summary>
        <p>{ko ? "현재 작업을 교체합니다. 같은 주일의 이전 작업은 예배 순서 구분과 제목이 일치하는 광고에 연결됩니다. 구형 파일은 같은 버전에서만 열립니다." : "Replaces current edits. Earlier projects for this Sunday match by section and title. Legacy files require the same revision."}</p>
        <input disabled={locked} type="file" aria-label={ko ? "프로젝트 파일" : "Project file"} accept=".json" onChange={event => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (file) void importFile(file, false);
        }} />
      </details>
      {confirmed && teamArchive && <TeamArchive key={revision+"-"+teamCurrent} day={day} revision={revision} approved={approved} disabled={locked}
        onBusy={setBusy} onStatus={setStatus} onOpen={file => importFile(file, false, true)} onSaved={teamSaved}
        serialize={() => projectFile(day, revision, slides, sanctuary)} />}

    </div>}
    {confirmed && approved && <PosterStage day={day} revision={revision} slides={slides} busy={staging} onBusy={setStaging} disabled={busy} />}
  </div>;
}
