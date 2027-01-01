import { getArt } from "./art-catalog";
import { editions, isEdition } from "./slide-series";
import type { Region, Slide } from "./slide-design";

export const compositions = ["print", "arch", "paper"] as const;
export type Composition = typeof compositions[number];
export const compositionLabels = {
  print: ["원화", "Original"], arch: ["아치", "Arch"], paper: ["초대장", "Invitation"],
} as const;

// Only layout names are remembered. Neither copy nor participant details go into storage.
export function choices(day: string, previous?: string) {
  const month = Number(day.slice(5, 7));
  const first = month >= 3 && month <= 5 ? "paper" : month >= 6 && month <= 8 ? "arch" : "print";
  const order = [first, ...compositions.filter(c => c !== first)] as Composition[];
  return [...order.filter(c => c !== previous), ...order.filter(c => c === previous)];
}

function palette({ posterDay: day, theme }: Slide) {
  if (isEdition(theme)) {
    const { ink, paper, spot } = editions[theme];
    return [ink, paper, spot];
  }
  if (theme === "group") return ["#143e33", "#fff5e4", "#953922"];
  if (theme === "flowers") return ["#34432b", "#fff9ed", "#823544"];
  if (theme === "letter") return ["#633221", "#fff2dd", "#843219"];
  const m = Number(day?.slice(5,7));
  if (m >= 3 && m <= 5) return ["#324739", "#fff8e9", "#a04531"];
  if (m >= 6 && m <= 8) return ["#103e53", "#fff6dc", "#99502a"];
  if (m >= 9 && m <= 11) return ["#582b20", "#fff0d8", "#854018"];
  return ["#102943", "#fff6e2", "#8c392b"];
}

export function alternateRegions(slide: Slide, large: boolean) {
  const arch = slide.composition === "arch";
  const [ink, cream, accent] = palette(slide);
  const qr = slide.url ? (arch ? [1440, 630, 336] : [1260, 374, 336]) : [];
  const design = slide.artId && getArt(slide.artId);
  const subject = design || (isEdition(slide.theme) ? editions[slide.theme] : null);
  const x = arch ? 134 : slide.url ? 740 : 960;
  const width = arch ? 930 : slide.url ? 900 : 1250;
  const boxes: Region[] = [
    { text: slide.title, x, y: 360, width, height: 278, max: 124, min: large ? 84 : 68,
      face: arch ? subject?.face ?? "bold" : "serif", color: arch ? cream : ink, tracking: -.04, centered: !arch },
    { text: slide.body, x, y: 721, width, height: 343, max: large ? 88 : 63, min: large ? 84 : 46,
      face: "body", color: arch ? cream : accent, tracking: -.025, centered: !arch },
  ];
  return { boxes, qr };
}

export function paintAlternate(ctx: CanvasRenderingContext2D, slide: Slide, art?: HTMLImageElement) {
  const [ink, cream, accent] = palette(slide);
  ctx.save();
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1920, 1080);
  if (slide.composition === "arch") {
    ctx.fillStyle = cream;
    ctx.fillRect(134, 153, 105, 6);
    ctx.fillRect(134, 940, 900, 2);
    ctx.beginPath();
    ctx.arc(1490, 469, 326, Math.PI, 2 * Math.PI);
    ctx.lineTo(1816, 1080);
    ctx.lineTo(1164, 1080);
    ctx.closePath();
    ctx.clip();
    if (art) {
      const design = getArt(slide.artId);
      // The ticket stub and the chapel sit at the right edge of their prints.
      const focus = slide.photo ? 960 : design ? (design.x < 10 ? 1440 : design.x >= 63 ? 465 : 960) : isEdition(slide.theme) ? editions[slide.theme].focus : ({ desk: 1570, night: 1540, trip: 865, group: 1550, letter: 1550,
        flowers: 960, sky: 960, notice: 960 })[slide.theme];
      if (!slide.photo && !design && isEdition(slide.theme)) {
        ctx.drawImage(art, 1490 - focus * .86, 152, 1920 * .86, 929);
      } else ctx.drawImage(art, 1490 - focus, 0, 1920, 1080);
    }
    else {
      ctx.fillStyle = cream; ctx.fillRect(1164, 0, 652, 1080);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(1490, 640, 253, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    if (art) ctx.drawImage(art, 0, 0, 1920, 1080);
    ctx.fillStyle = cream;
    ctx.fillRect(186, 104, 1548, 872);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(211, 129, 1498, 822);
    if (isEdition(slide.theme)) {
      printMark(ctx, slide, accent);
      ctx.restore();
      return;
    }
    ctx.fillStyle = accent;
    ctx.fillRect((slide.url ? 740 : 960) - 60, 519, 120, 4);
  }
  ctx.restore();
}

// Letterpress marks sit between the two measured text regions. On QR prints
// the entire ornament moves with the copy, never into the code's quiet zone.
function printMark(ctx: CanvasRenderingContext2D, slide: Slide, ink: string) {
  ctx.save();
  ctx.translate(slide.url ? 740 : 960, 524);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2;
  const line = (x: number, y: number, w: number, h: number) => {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(w, h); ctx.stroke();
  };
  line(-203, 0, -58, 0); line(58, 0, 203, 0);
  ctx.lineWidth = 4;
  if (slide.theme === "dawn" || slide.theme === "course") {
    ctx.beginPath(); ctx.arc(0, 15, 20, Math.PI, 2 * Math.PI); ctx.fill();
    line(-39, 16, 39, 16);
    for (let i = 0; i <= 6; i++) {
      const angle = Math.PI * (i + 1) / 8;
      line(26 * Math.cos(angle), 15 - 26 * Math.sin(angle), 39 * Math.cos(angle), 15 - 39 * Math.sin(angle));
    }
  } else if (slide.theme === "giving" || slide.theme === "table") {
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(15 * side, -5, 10, 22, side * .83, 0, Math.PI * 2); ctx.fill();
    }
    line(0, 3, 0, 22);
  } else if (slide.theme === "mission" || slide.theme === "scripture") {
    ctx.beginPath(); ctx.arc(0, 0, 23, 0, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 23, .35, 0, 2 * Math.PI); ctx.stroke();
    line(-24, 0, 24, 0);
  } else {
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 8);
      line(0, i % 2 ? -31 : -22, 0, i % 2 ? 31 : 22);
    }
  }
  ctx.restore();
}
