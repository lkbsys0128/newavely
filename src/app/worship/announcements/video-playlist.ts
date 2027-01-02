import { textRegions, type Slide } from "./slide-design";

type Side = "left" | "right";
export type VideoEntry = ({ original: number } | { file: File; reviewed: boolean }) & { side?: Side };

export function initialPlaylist(count: number): VideoEntry[] {
  return Array.from({ length: count }, (_, original) => ({ original }));
}

export function moveExtra(list: VideoEntry[], from: number, to: number) {
  if (!list[from] || !("file" in list[from]) || !list[to]) return list;
  const next = list.slice();
  next.splice(from, 1);
  next.splice(to, 0, list[from]);
  return next;
}

export function canAddImages(list: VideoEntry[], files: File[]) {
  if (list.length + files.length > 60) return "limit";
  const bytes = list.reduce((n, item) => n + ("file" in item ? item.file.size : 0), 0);
  if (files.some(f => !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
      !f.size || f.size > 8 * 1024 * 1024) ||
      files.reduce((n, f) => n + f.size, bytes) > 64 * 1024 * 1024) return "invalid";
}

// Generated QR coordinates are known. Imported images are checked in the preview.
export function timerPosition(item: VideoEntry, slides: Slide[], sanctuary: boolean): Side {
  if (item.side) return item.side;
  if ("original" in item) {
    const slide = slides[item.original];
    if (slide.url && !slide.finished) {
      const [x, y, size] = textRegions(slide, sanctuary).qr;
      if (x + size >= 1600 && y + size >= 916) return "left";
    }
  }
  return "right";
}

export async function drawExtra(canvas: HTMLCanvasElement, file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx || bitmap.width * bitmap.height > 16777216) throw Error("image size");
    // Preserve all four edges, including QR codes on non-widescreen artwork.
    const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale, h = bitmap.height * scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    return true;
  } finally { bitmap.close(); }
}
