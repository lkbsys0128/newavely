import "./slide-fonts.module.css";
import { isEdition } from "./slide-series";
import { drawSlide, needsArt, slideFonts, usesPoster, type Slide } from "./slide-design";

const artwork = new Map<string, Promise<HTMLImageElement>>();
function loadImage(source: string) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}
function background(slide: Slide, print: boolean) {
  if (slide.photo) return loadImage(slide.photo);
  if (!needsArt(slide.theme)) return;
  const key = (print || isEdition(slide.theme) ? "print/" : "") + slide.theme;
  if (!artwork.has(key)) {
    artwork.set(key, loadImage("/newave/slides/" + key + ".webp").catch(error => {
      artwork.delete(key);
      throw error;
    }));
  }
  return artwork.get(key);
}

export async function render(canvas: HTMLCanvasElement, slide: Slide, sanctuary: boolean, symbol?: SVGSVGElement | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  const alternate = slide.composition && slide.composition !== "print";
  const print = !!alternate || usesPoster(slide, sanctuary);
  const faces = slide.typography === "bulletin" ? ["400 64px BulletinSans", "700 64px BulletinSans"] :
    alternate ? ["600 64px NWBody", "800 64px NWSerif"] : slideFonts(slide.theme, print);
  if (slide.composition === "arch" && isEdition(slide.theme)) faces.push(...slideFonts(slide.theme, true));
  const [sheet, ...fonts] = await Promise.all([background(slide, print), ...faces.map(face => document.fonts.load(face))]);
  if (fonts.some(f => !f.length)) throw Error("font");
  const code = symbol && slide.url ? await loadImage("data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(symbol))) : undefined;
  ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  return drawSlide(ctx, slide, sheet, code, sanctuary);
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
