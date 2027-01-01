"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "./language-provider";
import media from "./media-image.module.css";

// Copy only the clicked card's already decoded pixels. Never serialize, cache or
// request a second thumbnail, including when the source is a cross-origin photo.
export function CardPreview({ buttonId }: { buttonId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const source = document.getElementById(buttonId)?.querySelector<HTMLImageElement | HTMLCanvasElement>(
      'img, [data-media="ready"] canvas',
    );
    if (!canvas || !source) return;
    // A thumbnail that finishes later can paint a preview, but must not resize an open dialog.
    const measuredAtOpen = !(source instanceof HTMLImageElement) || source.complete;
    const copy = () => {
      if (canvas.parentElement?.dataset.media !== "pending") return;
      const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
      if (!width || !height) return;
      const scale = Math.min(1, 640 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      if (measuredAtOpen) canvas.parentElement.style.setProperty("--card-ratio", width + " / " + height);
      canvas.hidden = false;
    };
    if (!measuredAtOpen) {
      source.addEventListener("load", copy);
      return () => source.removeEventListener("load", copy);
    }
    copy();
  }, [buttonId]);
  return <canvas ref={ref} aria-hidden="true" hidden className={media.preview} />;
}

type Props = {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  previewId?: string;
  zoom?: number;
  error?: string;
  loadingLabel?: string;
};

export function MediaImage(props: Props) {
  return <ImageRequest key={props.src} {...props} />;
}

function ImageRequest({ src, alt, className, previewId, eager, zoom, error, loadingLabel }: Props) {
  const { locale } = useLanguage();
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"pending" | "ready" | "failed">("pending");
  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    let stale = false;
    const reveal = async () => {
      // A decode can be interrupted even though the browser can display the file.
      try { await image.decode(); } catch { /* Check the actual pixels below. */ }
      if (!stale) setState(image.naturalWidth ? "ready" : "failed");
    };
    function fail() { setState("failed"); }
    if (image.complete) void reveal();
    else {
      image.addEventListener("load", reveal);
      image.addEventListener("error", fail);
    }
    return () => {
      stale = true;
      image.removeEventListener("load", reveal);
      image.removeEventListener("error", fail);
    };
  }, []);
  return <span className={media.surface + (className ? " " + className : "")} data-media={state}
    aria-busy={state === "pending"} style={zoom && state === "ready" ? { width: zoom + "%" } : undefined}>
    {previewId && state !== "failed" && <CardPreview buttonId={previewId} />}
    {state === "failed" ? <span className={media.error} role="alert">
      {error ?? (locale === "ko" ? "이미지를 불러오지 못했어요" : "Could not load image")}
    </span> : <>
      {loadingLabel && state === "pending" && <span className={media.status} role="status">{loadingLabel}</span>}
      {/* Keep signed URLs, local blobs and external scores out of the image proxy. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} className={media.reveal} alt={alt} loading={eager ? "eager" : "lazy"}
        decoding="async" referrerPolicy="no-referrer" src={src} />
    </>}
  </span>;
}
