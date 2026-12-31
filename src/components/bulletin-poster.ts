import "../app/worship/announcements/slide-fonts.module.css";
import { drawSlide, needsArt, slideFonts, suggest, type Slide } from "../app/worship/announcements/slide-design";

export async function paintBulletin(canvas: HTMLCanvasElement, subject: string, title: string, body: string, day: string) {
  if (!day) return false;
  const theme = suggest(subject);
  const slide: Slide = { title, body, theme, url: "", posterDay: day, phase: "start", review: false, checked: false };
  // Assets and faces are local. The screen's original URL, roster and script
  // are never fetched; links remain accessible HTML in the reader.
  const art = needsArt(theme) ? new Image() : undefined;
  if (art) art.src = "/newave/slides/print/" + theme + ".webp";
  const [, ...fonts] = await Promise.all([art?.decode(), ...slideFonts(theme, true).map(face => document.fonts.load(face))]);
  if (!canvas.isConnected || fonts.some(f => !f.length)) return false;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  if (drawSlide(ctx, slide, art)) return true;
  // Never crop a long sentence in the illustration. The complete text is in the reader.
  return drawSlide(ctx, { ...slide, body: /[가-힣]/.test(title) ? "자세한 내용 보기" : "View details" }, art);
}
