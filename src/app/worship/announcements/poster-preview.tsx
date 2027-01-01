"use client";

import { useEffect, useRef, useState } from "react";
import media from "@/components/media-image.module.css";
import { QRCodeSVG } from "qrcode.react";
import { useLanguage } from "@/components/language-provider";
import type { Slide } from "./slide-design";
import { render } from "./studio-render";
import css from "./slide-output.module.css";

export function PosterPreview({ slide, large = false, resolution = "hd", onFit }: {
  slide: Slide; large?: boolean; resolution?: "light" | "hd"; onFit?: (fits: boolean) => void;
}) {
  const { locale } = useLanguage();
  const node = useRef<HTMLCanvasElement>(null);
  const symbol = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"pending" | "ready" | "failed">("pending");
  const { theme, artId, composition, photo, body, title, posterDay, phase, url, frame } = slide;
  useEffect(() => {
    const target = node.current;
    if (!target) return;
    let stale = false;
    const buffer = document.createElement("canvas");
    // Measure at full size, downsample only the finished thumbnail.
    buffer.width = 1920; buffer.height = 1080;
    const slide: Slide = { theme, artId, composition, photo, body, title, posterDay, phase, url, frame, checked: false, review: false };
    render(buffer, slide, large, symbol.current?.querySelector("svg"), false, resolution).catch(() => false).then(ok => {
      if (!stale) {
        const ctx = target.getContext("2d");
        ctx?.clearRect(0, 0, target.width, target.height);
        if (ok) ctx?.drawImage(buffer, 0, 0, target.width, target.height);
        setState(ok ? "ready" : "failed");
        onFit?.(ok);
      }
      buffer.width = 0;
    });
    return () => { stale = true; };
  }, [theme, artId, composition, photo, body, title, posterDay, phase, url, frame, large, resolution, onFit]);
  return <span className={css.thumb + " " + media.surface} data-media={state}>
    {url && <span hidden ref={symbol}><QRCodeSVG value={url} size={320} level="M" marginSize={4} /></span>}
    <canvas className={media.reveal} ref={node} width={640} height={360} aria-hidden />
    {state === "failed" && <span>{locale === "ko" ? "문구·배경 확인" : "Check text or image"}</span>}
  </span>;
}
