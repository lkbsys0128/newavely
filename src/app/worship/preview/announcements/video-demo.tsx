"use client";

// Isolated development/Preview fixture only; no account or database data.
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { PreviewContext } from "@/components/preview-context";
import { useLanguage } from "@/components/language-provider";
import { useVideoSlides } from "../../announcements/video-slides";
import type { Slide } from "../../announcements/slide-design";
import ui from "../../announcements/announcement-ui.module.css";
import css from "../../announcements/slide-output.module.css";

const slides: Slide[] = [
  { title: "주일예배 환영", body: "함께 예배해요.", theme: "sky", phase: "start" },
  { title: "새가족 안내", body: "예배 후 데스크 방문", theme: "desk", phase: "start" },
  { title: "말씀과 묵상", body: "매일 말씀 읽기", theme: "scripture", phase: "end" },
  { title: "겨울 수련회", body: "1월 22일 금요일\n신청 안내", theme: "trip", phase: "end" },
  { title: "순 모임 안내", body: "순장님과 함께", theme: "group", phase: "end" },
  { title: "함께 기도해요", body: "함께 기도해요.", theme: "dawn", phase: "end" },
].map((slide, i) => ({ ...slide, url: i === 1 ? "https://example.com/preview" : "",
  review: true, checked: true })) as Slide[];

type Result = { url: string; size: number; elapsed: number; network: number; renderCount: number };
type Metadata = { duration: number; width: number; height: number };
export function VideoDemo() {
  const ko = useLanguage().locale === "ko";
  const qr = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<Result>();
  const [metadata, setMetadata] = useState<Metadata>();
  const [error, setError] = useState("");
  const video = useVideoSlides({ slides, sanctuary: false, codes: qr }, "demo", progress !== null, () => {
    setResult(undefined); setMetadata(undefined); setError("");
    if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = null; }
  });
  useEffect(() => () => {
    active.current?.abort();
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);
  async function generate() {
    if (active.current || !video.ready) return;
    const controller = new AbortController();
    active.current = controller;
    setProgress(0); setError(""); setResult(undefined); setMetadata(undefined);
    if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = null; }
    const start = performance.now();
    let renderCount = 0;
    try {
      const { makePreServiceVideo } = await import("../../announcements/pre-service-video");
      const file = await makePreServiceVideo({
        ...video.options, signal: controller.signal, progress: setProgress,
        drawSlide: async (canvas, i) => {
          renderCount++;
          const ok = await video.options.drawSlide(canvas, i);
          if (!ok) throw Error("Preview slide " + (i + 1) + " failed layout");
          return true;
        },
      });
      if (controller.signal.aborted) return;
      const elapsed = performance.now() - start;
      // Count fetch/XHR requests during this run, not static fonts/artwork/chunks.
      const network = performance.getEntriesByType("resource").filter(entry => entry.startTime >= start &&
        ["fetch", "xmlhttprequest"].includes((entry as PerformanceResourceTiming).initiatorType)).length;
      objectUrl.current = URL.createObjectURL(file);
      setResult({ url: objectUrl.current, size: file.size, elapsed, network, renderCount });
    } catch (cause) {
      setError(controller.signal.aborted ? "Cancelled" : cause instanceof Error ? cause.message : "Failed");
    } finally { active.current = null; setProgress(null); }
  }
  return <main className="main-content">
    <PreviewContext worship />
    <section className={css.section} aria-labelledby="video-demo-title">
      <h1 id="video-demo-title">{ko ? "예배 전 영상 · Preview 검증" : "Pre-service video · Preview test"}</h1>
      <p>{ko ? "개인정보 없는 예시 광고 6장입니다. 실제 HD 렌더러와 인코더를 사용하며 DB 저장은 하지 않습니다."
        : "Six synthetic announcements. Uses the actual HD renderer and encoder without database writes."}</p>
      <div hidden ref={qr}><span data-qr="1"><QRCodeSVG value="https://example.com/preview" size={320} level="M" marginSize={4}/></span></div>
      {video.editor}
      <div className={css.actions}>
        <button type="button" className={ui.action} disabled={progress !== null || !video.ready} onClick={generate}>
          {ko ? "10분 MP4 생성" : "Generate 10-minute MP4"}
        </button>
        {progress !== null && <button type="button" className={ui.compactAction} onClick={() => active.current?.abort()}>
          {ko ? "취소" : "Cancel"}</button>}
      </div>
      {progress !== null && <div className={css.videoProgress}>
        <span>{progress}%</span><progress max={100} value={progress} aria-label={ko ? "제작 진행률" : "Generation progress"}/>
      </div>}
      {error && <p role="alert">{error}</p>}
      {result && <>
        <h2>{ko ? "실제 생성 결과" : "Actual result"}</h2>
        <p role="status">{(result.size / 1024 / 1024).toFixed(2)} MiB · {(result.elapsed / 1000).toFixed(1)} s ·
          {ko ? " 렌더링 " : " Renders "}{result.renderCount} · Fetch/XHR {result.network}</p>
        {metadata && <p>{metadata.width} × {metadata.height} · {metadata.duration.toFixed(3)} s</p>}
        <video controls preload="metadata" src={result.url} playsInline
          style={{ display: "block", width: "100%", aspectRatio: "16/9", background: "#000" }}
          onLoadedMetadata={e => setMetadata({ duration: e.currentTarget.duration,
            width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })}/>
        <div className={css.actions}><a className={ui.action} href={result.url} download="Newavely-Preview-10min.mp4">
          {ko ? "테스트 MP4 다운로드" : "Download test MP4"}</a></div>
      </>}
    </section>
  </main>;
}
