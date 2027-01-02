import "./slide-fonts.module.css";
import { QRCodeSVG } from "qrcode.react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { storedZip } from "@/lib/stored-zip";
import { readSlideSource, checkSlideApproval } from "./slide-action";
import { loadTeamFile } from "./archive-transfer";
import { prepareSlides } from "./slide-design";
import { readProject } from "./studio-project";
import { render } from "./studio-render";
import { initialPlaylist, timerPosition } from "./video-playlist";
import type { TeamCopy } from "./project-archive";

export type ExportKind = "png" | "mp4";

export async function exportTeamMaterial(day: string, revision: number, copy: TeamCopy,
  kind: ExportKind, signal: AbortSignal, progress: (value: number) => void) {
  const source = await readSlideSource(day);
  if (!source?.approved || source.revision !== revision || !source.approvedAt) throw Error("changed");
  const result = await loadTeamFile(day, revision, copy);
  if (result.status !== "ok") throw Error(result.status);
  signal.throwIfAborted();
  // Only the final shared archive (not a personal draft) is opened. Restore
  // the phase and QR links from the same revision of the authorized source.
  const { slides, large } = readProject(await result.value.text(), day, revision, prepareSlides(source.rows, day));
  if (!slides.length || slides.length > 50) throw Error("project");
  const codes = document.createElement("div");
  codes.hidden = true;
  document.body.append(codes);
  const root = createRoot(codes);
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1080;
  try {
    flushSync(() => root.render(<>{slides.map((slide, i) => slide.url &&
      <div key={i} data-qr={i}><QRCodeSVG value={slide.url} size={320} level="M" marginSize={4} /></div>)}</>));
    const draw = (target: HTMLCanvasElement, i: number) =>
      render(target, slides[i], large, codes.querySelector<SVGSVGElement>('[data-qr="' + i + '"] svg') ?? undefined);
    let output: Blob;
    const prefix = "Newave-" + day + "-r" + revision;
    if (kind === "png") {
      const files: { name: string; data: ArrayBuffer }[] = [];
      for (let i = 0; i < slides.length; i++) {
        signal.throwIfAborted();
        if (!(await draw(canvas, i))) throw Error("render");
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error("png")), "image/png"));
        files.push({ name: String(i + 1).padStart(2, "0") + "_" + slides[i].phase + ".png", data: await blob.arrayBuffer() });
        progress(Math.round(100 * (i + 1) / slides.length));
      }
      output = storedZip(files);
    } else {
      const { makePreServiceVideo } = await import("./pre-service-video");
      const list = initialPlaylist(slides.length);
      output = await makePreServiceVideo({ count: list.length, drawSlide: draw,
        timerSide: i => timerPosition(list[i], slides, large), signal, progress });
    }
    signal.throwIfAborted();
    if (await checkSlideApproval(day, revision) !== "ok") throw Error("changed");
    signal.throwIfAborted();
    const link = document.createElement("a");
    const url = URL.createObjectURL(output);
    link.href = url;
    link.download = prefix + (kind === "png" ? (large ? "-screen.zip" : ".zip") : "-pre-service-10min.mp4");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } finally {
    root.unmount();
    codes.remove();
    canvas.width = canvas.height = 0;
  }
}
