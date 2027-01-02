import { avcMp4Parts, type AvcSample } from "./pre-service-mp4";

export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS = 30;
export const VIDEO_SECONDS = 600;
export const SLIDE_SECONDS = 10;
export const TIMER_SECONDS = 180;
export const VIDEO_FRAMES = VIDEO_SECONDS * VIDEO_FPS;
const MAX_SLIDES = VIDEO_SECONDS / SLIDE_SECONDS;
const MAX_BYTES = 250 * 1024 * 1024;

export function framePlan(frame: number, slideCount: number) {
  if (!Number.isInteger(slideCount) || slideCount < 1 || slideCount > MAX_SLIDES ||
      !Number.isInteger(frame) || frame < 0 || frame >= VIDEO_FRAMES) throw Error("frame plan");
  const second = Math.floor(frame / VIDEO_FPS);
  return {
    slide: Math.floor(second / SLIDE_SECONDS) % slideCount,
    countdown: second < VIDEO_SECONDS - TIMER_SECONDS ? null :
      frame === VIDEO_FRAMES - 1 ? 0 : VIDEO_SECONDS - second,
  };
}

export function timerText(seconds: number) {
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

export function drawVideoFrame(ctx: CanvasRenderingContext2D, slide: CanvasImageSource, countdown: number | null,
  side: "left" | "right" = "right") {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  ctx.drawImage(slide, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  if (countdown === null) return;

  // Keep the same framing at 07:00. Only the small clock has a backdrop.
  const x = side === "left" ? 48 : VIDEO_WIDTH - 48 - 256;
  const y = VIDEO_HEIGHT - 48 - 100;
  ctx.fillStyle = "rgba(12, 19, 32, .76)";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, 256, 100, 22);
  else ctx.rect(x, y, 256, 100);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 68px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(timerText(countdown), x + 128, y + 52);
}

function abortIfNeeded(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
}
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0));

async function config() {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") throw Error("unsupported");
  for (const codec of ["avc1.420028", "avc1.42E028"]) {
    const candidate: VideoEncoderConfig = {
      codec, width: VIDEO_WIDTH, height: VIDEO_HEIGHT, framerate: VIDEO_FPS,
      bitrate: 3_000_000, bitrateMode: "variable", latencyMode: "quality",
      avc: { format: "avc" },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(candidate)).supported) return candidate;
    } catch { /* Try the other baseline profile identifier. */ }
  }
  throw Error("unsupported");
}

export async function makePreServiceVideo({
  count, drawSlide, signal, progress, timerSide,
}: {
  count: number;
  timerSide?: (index: number) => "left" | "right";
  drawSlide: (canvas: HTMLCanvasElement, index: number) => Promise<boolean>;
  signal: AbortSignal;
  progress: (percent: number) => void;
}): Promise<Blob> {
  framePlan(0, count);
  const encoderConfig = await config();
  abortIfNeeded(signal);
  const source = document.createElement("canvas");
  const output = document.createElement("canvas");
  source.width = output.width = VIDEO_WIDTH;
  source.height = output.height = VIDEO_HEIGHT;
  const ctx = output.getContext("2d", { alpha: false });
  if (!ctx) throw Error("canvas");
  // Retain compressed PNGs, not 60 full decoded RGBA surfaces. Each original
  // slide uses the existing HD renderer once (including QR and imported PNG).
  const pngs: Blob[] = [];
  let cachedBytes = 0;
  let encodedBytes = 0;
  let decoder: Uint8Array<ArrayBuffer> | undefined;
  let failed: unknown;
  let bitmap: ImageBitmap | undefined;
  let visual: VideoFrame | undefined;
  const samples: AvcSample[] = [];
  const encoder = new VideoEncoder({
    error: error => { failed = error; },
    output: (chunk, meta) => {
      // Baseline profile has no B frames; quality mode avoids real-time drops.
      // Refuse dropped or reordered frames instead of exporting a broken file.
      if (chunk.timestamp !== Math.round(samples.length * 1_000_000 / VIDEO_FPS)) {
        failed = Error("frame order"); return;
      }
      if (meta?.decoderConfig?.description) {
        const d = meta.decoderConfig.description;
        const raw = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
        const next = Uint8Array.from(raw);
        if (decoder && (next.length !== decoder.length || next.some((v, i) => v !== decoder![i]))) {
          failed = Error("config changed"); return;
        }
        decoder = next;
      }
      encodedBytes += chunk.byteLength;
      if (encodedBytes > MAX_BYTES) { failed = Error("video size limit"); return; }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key" });
    },
  });
  const cancel = () => { if (encoder.state !== "closed") encoder.close(); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    abortIfNeeded(signal);
    for (let i = 0; i < count; i++) {
      abortIfNeeded(signal);
      source.getContext("2d")?.clearRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
      if (!await drawSlide(source, i)) throw Error("slide render");
      const png = await new Promise<Blob>((resolve, reject) => source.toBlob(blob =>
        blob ? resolve(blob) : reject(Error("png")), "image/png"));
      cachedBytes += png.size;
      if (cachedBytes > MAX_BYTES) throw Error("image size limit");
      pngs.push(png);
      progress(Math.floor(10 * (i + 1) / count));
      await pause();
    }
    encoder.configure(encoderConfig);
    let last = { slide: -1, countdown: null as number | null };
    for (let i = 0; i < VIDEO_FRAMES; i++) {
      abortIfNeeded(signal);
      if (failed) throw failed;
      const plan = framePlan(i, count);
      const changed = plan.slide !== last.slide || plan.countdown !== last.countdown;
      if (plan.slide !== last.slide) {
        bitmap?.close();
        bitmap = await createImageBitmap(pngs[plan.slide]);
      }
      if (changed) {
        if (!bitmap) throw Error("bitmap");
        drawVideoFrame(ctx, bitmap, plan.countdown, timerSide?.(plan.slide));
        visual?.close();
        visual = new VideoFrame(output, { timestamp: 0 });
        last = plan;
      }
      const timestamp = Math.round(i * 1_000_000 / VIDEO_FPS);
      const duration = Math.round((i + 1) * 1_000_000 / VIDEO_FPS) - timestamp;
      const frame = new VideoFrame(visual!, { timestamp, duration });
      try { encoder.encode(frame, { keyFrame: i % (2 * VIDEO_FPS) === 0 }); }
      finally { frame.close(); }
      // Backpressure and cooperative scheduling keep the browser responsive.
      while (encoder.encodeQueueSize > 6) {
        abortIfNeeded(signal);
        if (failed) throw failed;
        await pause();
      }
      if (i % VIDEO_FPS === 0) {
        progress(10 + Math.floor(89 * i / VIDEO_FRAMES));
        await pause();
      }
    }
    abortIfNeeded(signal);
    await encoder.flush();
    abortIfNeeded(signal);
    if (failed) throw failed;
    if (!decoder || samples.length !== VIDEO_FRAMES) throw Error("incomplete video");
    const blob = new Blob(avcMp4Parts(samples, decoder, VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_FPS), { type: "video/mp4" });
    progress(100);
    return blob;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (encoder.state !== "closed") encoder.close();
    visual?.close();
    bitmap?.close();
    source.width = output.width = 0;
  }
}
