import { artKey, getArt } from "./art-catalog";
import { initialFrame, type TextBlock } from "./free-layout";
import "./slide-fonts.module.css";
import { isEdition } from "./slide-series";
import { drawSlide, layout, font, needsArt, slideFonts, usesPoster, type Slide } from "./slide-design";

const artwork = new Map<string, Promise<HTMLImageElement>>();
function loadImage(source: string) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}
function background(slide: Slide, print: boolean, resolution: "light" | "hd") {
  if (slide.photo) return loadImage(slide.photo);
  if (slide.frame?.cover) return;
  const art = getArt(slide.artId);
  const key = art ? artKey(art, resolution) : needsArt(slide.theme)
    ? (print || isEdition(slide.theme) ? "print/" : "") + slide.theme : undefined;
  if (!key) return;
  return cachedArtwork(key);
}

function cachedArtwork(key: string) {
  // Reuse in-flight decodes across canvases and retain only four recent originals.
  const cached = artwork.get(key);
  if (cached) {
    artwork.delete(key);
    artwork.set(key,cached);
    return cached;
  }
  const pending = loadImage("/newave/slides/" + key + ".webp").catch(error => {
    if (artwork.get(key) === pending) artwork.delete(key);
    throw error;
  });
  artwork.set(key,pending);
  if (artwork.size > 4) artwork.delete(artwork.keys().next().value!);
  return pending;
}

export async function render(canvas: HTMLCanvasElement, slide: Slide, sanctuary: boolean, symbol?: SVGSVGElement | null, preview = false,
  resolution: "light" | "hd" = "hd") {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  if (slide.finished) {
    const finished = await loadImage(slide.finished);
    if (finished.naturalWidth !== 1920 || finished.naturalHeight !== 1080) throw Error("dimensions");
    ctx.drawImage(finished,0,0,canvas.width,canvas.height);
    return true;
  }
  const alternate = slide.composition && slide.composition !== "print";
  const print = !!alternate || usesPoster(slide, sanctuary);
  const art = getArt(slide.artId);
  const faces = slide.typography === "bulletin" ? ["400 64px BulletinSans", "700 64px BulletinSans"]
    : slide.frame ? [...new Set([font(slide.frame.title.face,64),font(slide.frame.body.face,64),font("body",64)])] : alternate ? ["600 64px NWBody", "800 64px NWSerif"] :
    art ? [font("body",64), font(art.face,64), ...(sanctuary ? [] : [font(art.mark==="italic"?"italic":"poster",64)])]
    : slideFonts(slide.theme, print);
  if (art && slide.composition === "arch") faces.push(font(art.face,64));
  else if (slide.composition === "arch" && isEdition(slide.theme)) faces.push(...slideFonts(slide.theme, true));
  const cover = slide.frame?.cover;
  if (cover) faces.push(font(cover.face,400));
  const [sheet, foreground, ...fonts] = await Promise.all([background(slide, print, resolution),
    cover ? cachedArtwork("layers/" + cover.scene) : undefined, ...faces.map(face => document.fonts.load(face))]);
  if (fonts.some(f => !f.length)) throw Error("font");
  const code = symbol && slide.url ? await loadImage("data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(symbol))) : undefined;
  ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  return drawSlide(ctx, slide, sheet, code, sanctuary, preview, foreground);
}

// Crop to the output frame and re-encode, excluding any camera metadata.
export async function photoBackground(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) throw Error("type");
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const scale = Math.max(1920/image.width,1080/image.height);
    const w = image.width * scale, h = image.height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("canvas");
    ctx.drawImage(image, (1920-w)/2, (1080-h)/2, w, h);
    const data = canvas.toDataURL("image/jpeg", .88);
    if (!data.startsWith("data:image/jpeg;base64,") || data.length > 3000000) throw Error("size");
    return data;
  } finally { URL.revokeObjectURL(url); }
}

// A finished PNG is a whole slide. Preserve its edges and never add text or a second QR.
export async function importFinished(file: File) {
  if (file.type !== "image/png" || file.size > 8*1024*1024 || file.size < 24) throw Error("type");
  const header = new DataView(await file.slice(0,24).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452 || header.getUint32(16)*header.getUint32(20) > 16777216) throw Error("dimensions");
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = 1920; canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("canvas");
    const scale = Math.min(1920/image.naturalWidth,1080/image.naturalHeight);
    const width = image.naturalWidth*scale, height = image.naturalHeight*scale;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0,0,1920,1080);
    ctx.drawImage(image,(1920-width)/2,(1080-height)/2,width,height);
    return canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

// Find the largest pair of sizes that fits without rewriting or truncating.
export async function fitCopy(slide:Slide,large:boolean) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  const frame = slide.frame ?? initialFrame(slide,large);
  await Promise.all([frame.title.face,frame.body.face,"body" as const].map(face=>document.fonts.load(font(face,64))));
  for (let scale=100;scale>=0;scale-=4) {
    const adjust = (block:TextBlock)=>({...block,size:Math.max(20,Math.floor(block.size*scale/100))});
    const candidate = {...frame,title:adjust(frame.title),body:adjust(frame.body)};
    if (layout(ctx,{...slide,frame:candidate},large)) return candidate;
  }
}
