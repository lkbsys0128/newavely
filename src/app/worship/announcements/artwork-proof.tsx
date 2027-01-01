"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { Slide } from "./slide-design";
import { render } from "./studio-render";
import css from "./slide-output.module.css";
import ui from "./announcement-ui.module.css";

// Demo only. Keep the export, review state and editable canvas independent of the comparison.
export function ArtworkProof({ slide, sanctuary, ko }: { slide: Slide; sanctuary: boolean; ko: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const symbol = useRef<HTMLSpanElement>(null);
  const [resolution, setResolution] = useState<"hd" | "light" | null>(null);
  const [zoom, setZoom] = useState(false);
  const [state, setState] = useState<"pending" | "ready" | "failed">("pending");
  const label = ko ? "화질 비교" : "Compare detail";

  useEffect(() => {
    if (!resolution || !canvas.current) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    let stale = false;
    const buffer = document.createElement("canvas");
    buffer.width = 1920;
    buffer.height = 1080;
    render(buffer, slide, sanctuary, symbol.current?.querySelector("svg"), true, resolution)
      .then(() => {
        if (stale) return;
        canvas.current?.getContext("2d")?.drawImage(buffer, 0, 0);
        setState("ready");
      })
      .catch(() => {
        if (stale) return;
        canvas.current?.getContext("2d")?.clearRect(0,0,1920,1080);
        setState("failed");
      })
      .finally(() => { buffer.width = 0; });
    return () => { stale = true; };
  }, [resolution, slide, sanctuary]);

  function select(next: "light" | "hd") {
    if (resolution === next) return;
    setState("pending");
    setResolution(next);
  }

  return <>
    <button type="button" className={ui.textAction} onClick={() => {
      setZoom(false);
      select("hd");
    }}>{label}</button>
    <dialog ref={dialog} className={css.proof} aria-label={label} onClose={() => setResolution(null)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      {resolution && <div>
        <div className={css.switcher}>
          <button type="button" aria-pressed={resolution === "light"} onClick={() => select("light")}>
            {ko ? "기존" : "Before"} 464×261
          </button>
          <button type="button" aria-pressed={resolution === "hd"} onClick={() => select("hd")}>
            {ko ? "새 원화" : "New"} 1920×1080
          </button>
        </div>
        <div className={css.proofFrame} data-zoom={zoom} aria-busy={state==="pending"}>
          {slide.url && <span ref={symbol} hidden><QRCodeSVG value={slide.url} size={320} level="M" marginSize={4} /></span>}
          <canvas ref={canvas} width={1920} height={1080} role="img" aria-label={slide.title} />
        </div>
        <div className={css.actions}>
          <button type="button" className={ui.textAction} onClick={() => setZoom(!zoom)}>
            {zoom ? (ko ? "화면 맞춤" : "Fit to screen") : (ko ? "100% 확대" : "Actual size")}
          </button>
          <span role="status">{state === "pending" ? (ko ? "불러오는 중…" : "Loading…") :
            state === "failed" ? (ko ? "원화를 열지 못했어요" : "Image unavailable") : ""}</span>
          <button type="button" className={ui.textAction} onClick={() => dialog.current?.close()}>{ko ? "닫기" : "Close"}</button>
        </div>
      </div>}
    </dialog>
  </>;
}
