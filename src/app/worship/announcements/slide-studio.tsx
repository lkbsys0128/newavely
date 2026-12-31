"use client";
import "./slide-fonts.module.css";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useLanguage } from "@/components/language-provider";
import type { SlideProps } from "./approved-slides";
import { checkSlideApproval } from "./slide-action";
import { drawSlide, needsArt, needsReview, prepareSlides, screenSlide, slideFonts, usesPoster, themes, type Slide, type Theme } from "./slide-design";
import { posterNames } from "./slide-posters";
import { summarizeSlide } from "./slide-summary";
import { pngZip } from "./slide-files";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

const artwork = new Map<string, Promise<HTMLImageElement>>();
function background(theme: Theme, print: boolean) {
  const key = (print ? "print/" : "") + theme;
  if (!needsArt(theme)) return;
  if (!artwork.has(key)) {
    artwork.set(key, loadImage("/newave/slides/" + key + ".webp").catch(error => {
      artwork.delete(key);
      throw error;
    }));
  }
  return artwork.get(key);
}
function loadImage(source: string) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}

async function render(canvas: HTMLCanvasElement, slide: Slide, sanctuary: boolean, symbol?: SVGSVGElement | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  const print = usesPoster(slide, sanctuary);
  const [sheet, ...fonts] = await Promise.all([
    background(slide.theme, print),
    ...slideFonts(slide.theme, print).map(face => document.fonts.load(face)),
  ]);
  if (fonts.some(loaded => !loaded.length)) throw Error("font");
  const code = symbol && slide.url ? await loadImage("data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(symbol))) : undefined;
  return drawSlide(ctx, slide, sheet, code, sanctuary);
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
  sky: ["짧은 환영 인사를 중앙에 배치합니다.", "Keep the centered welcome short."],
  desk: ["첫 줄에 이동할 장소를, 다음 줄에 세부 안내를 적으세요.", "Put directions first and details on the following lines."],
  flowers: ["이름을 쉼표나 줄바꿈으로 구분하면 같은 크기로 표시합니다.", "Separate Korean names with commas or line breaks for equal sizing."],
  night: ["첫 줄에는 날짜를, 다음 줄에는 시간과 장소를 적으세요.", "Put the date first, then time and venue on the next line."],
  trip: ["첫 줄에 일정과 장소를, 다음 줄에 신청 방법을 적으세요.", "Put dates and venue first, then sign-up details on a new line."],
  group: ["첫 줄에 가장 중요한 변경 사항을 적으세요.", "Put the most important change on the first line."],
  letter: ["개인 사정은 빼고 감사 인사를 짧게 적으세요.", "Keep the thank-you short and omit private details."],
  notice: ["제목과 안내를 짧게 적으세요.", "Use a short heading and message."],
};

export default function SlideStudio({ day, revision, rows }: SlideProps) {
  const { t, locale } = useLanguage();
  const ko = locale === "ko";
  const [original] = useState(() => prepareSlides(rows, day));
  const [drafts] = useState(() => original.map(screenSlide).map(summarizeSlide));
  const [slides, setSlides] = useState(drafts);
  const [sanctuary, setSanctuary] = useState(false);
  const [position, setPosition] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [fault, setFault] = useState<"size" | "load" | "">("");
  const preview = useRef<HTMLCanvasElement>(null);
  const codes = useRef<HTMLDivElement>(null);
  const exporting = useRef(false);
  const current = slides[position];
  const source = original[position];
  const draft = drafts[position];
  const menu = current && !current.url && !sanctuary ? posterNames : themes;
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

  if (!current) return <p>{ko ? "제작할 시작·예배 후 광고가 없습니다." : "No opening or closing announcements."}</p>;

  function edit(patch: Partial<Slide>) {
    setStatus("");
    setSlides(previous => previous.map((slide,i) => {
      if (i !== position) return slide;
      const next = { ...slide, checked: false, ...patch };
      return { ...next, review: original[i].review || (drafts[i].review && next.body !== original[i].body) || next.theme === "flowers" || needsReview(next.title, next.body) };
    }));
  }

  async function download(all: boolean) {
    if (exporting.current) return;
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
        if (slide.review && !slide.checked) {
          setPosition(i);
          setStatus(number + " · " + t("slideCheck"));
          return;
        }
        const ok = await render(canvas, slide, sanctuary, codes.current?.querySelector<SVGSVGElement>('[data-qr="'+i+'"] svg'));
        if (!ok) { setPosition(i); setStatus(number + " · " + tooLong); return; }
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
      const prefix = "Newave-" + day + "-r" + revision + (sanctuary ? "-screen" : "");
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
    <p>{ko ? "긴 광고는 화면용으로 요약합니다. 편집한 내용은 이 페이지에만 남고 확정 원문은 유지됩니다."
      : "Long announcements are condensed for the screen. Edits stay on this page and leave approved copy unchanged."}</p>
    <fieldset disabled={busy} className={css.controls}>
      <legend>{ko ? "슬라이드 편집" : "Edit slides"}</legend>
      <label className={css.wide + " " + css.check}>
        <input type="checkbox" checked={sanctuary} onChange={event => {
          setSanctuary(event.target.checked);
          setSlides(deck => deck.map(s => ({ ...s, checked: false })));
          setStatus("");
        }} />
        {ko ? "큰 글씨로 보기 · 전체 슬라이드에 적용" : "Large text · All slides"}
      </label>
      <select aria-label={ko ? "광고 선택" : "Select announcement"} value={position}
        onChange={e => { setPosition(Number(e.target.value)); setStatus(""); }}>
        {slides.map((s,i) => <option key={i} value={i}>
          {i+1} / {slides.length} · {s.phase==="start" ? (ko?"시작":"Opening") : (ko?"예배 후":"Closing")} · {original[i].title}
          {s.review && !s.checked ? " · "+t("slideCheck") : ""}
        </option>)}
      </select>
      <div className={css.image}>
        <canvas ref={preview} width={1920} height={1080} aria-label={current.title + " · " + current.body} role="img" />
        {fault && <p role="alert">{fault==="size" ? tooLong : failure}
          {fault==="load" && <button className={ui.textAction} type="button" onClick={() => setRetry(n=>n+1)}>{ko?"다시 시도":"Retry"}</button>}</p>}
      </div>
      <div className={css.wide}>
        <details className={css.source} key={position}>
          <summary>{summarized && current.body === draft.body
            ? (ko ? "자동 요약 · 확정 원문과 비교" : "Auto summary · Compare approved copy")
            : (ko ? "확정 원문 보기" : "View approved copy")}</summary>
          <strong>{source.title}</strong>
          <p>{source.body}</p>
        </details>
        {summarized && (current.body !== draft.body || current.title !== draft.title) &&
          <button type="button" className={ui.textAction}
            onClick={() => edit({ title: draft.title, body: draft.body })}>
            {ko ? "자동 요약 다시 적용" : "Reapply auto summary"}
          </button>}
      </div>
      <label>{t("slideTemplate")}
        <select value={current.theme} onChange={e => edit({ theme: e.target.value as Theme })}>
          {Object.entries(menu).map(([key, names]) => <option key={key} value={key}>{names[ko ? 0 : 1]}</option>)}
        </select>
      </label>
      <label>{ko ? "화면 제목" : "Slide title"}
        <input value={current.title} maxLength={120} onChange={e => edit({ title: e.target.value })} />
      </label>
      <p className={css.wide}>{hints[current.theme][ko ? 0 : 1]}</p>
      <label className={css.wide}>{ko ? "화면 본문" : "Slide copy"}
        <textarea rows={3} value={current.body} onChange={e => edit({ body: e.target.value })} />
      </label>
      {current.review && <div className={css.wide}>
        {current.url && <p>QR · {current.url}</p>}
        {!current.url && original[position].review && <p>{ko ? "QR은 확정된 짧은 HTTPS 링크가 있을 때만 표시됩니다." : "QR requires a short, approved HTTPS URL."}</p>}
        <label className={css.check}>
          <input type="checkbox" checked={current.checked} onChange={e => edit({ checked: e.target.checked })} />
          {ko ? "원문과 대조해 일정, 개인정보와 QR 표시 여부를 확인했습니다." : "I checked the schedule, personal details and QR against the approved copy."}
        </label>
      </div>}
      <div className={css.actions}>
        <button type="button" className={ui.textAction} onClick={() => edit(original[position])}>{ko ? "원문과 서식 복원" : "Reset slide"}</button>
        <button type="button" className={ui.compactAction} onClick={() => download(false)}>{ko ? "이 장 PNG" : "This PNG"}</button>
        <button type="button" className={ui.action} onClick={() => download(true)}>{t("slideZip")}</button>
      </div>
    </fieldset>
    <p role="status">{status}</p>
  </div>;
}
