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
  const qr = slide.url ? (arch ? [1440, 650, 312] : [1260, 386, 308]) : [];
  const x = arch ? 134 : slide.url ? 740 : 960;
  const width = arch ? 930 : slide.url ? 900 : 1250;
  const boxes: Region[] = [
    { text: slide.title, x, y: 360, width, height: 278, max: 124, min: large ? 84 : 68,
      face: arch ? "bold" : "serif", color: arch ? cream : ink, tracking: -.04, centered: !arch },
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
      // The ticket stub and the chapel sit at the right edge of their prints.
      const focus = slide.photo ? 960 : ({ desk: 1570, night: 1540, trip: 865, group: 1550, letter: 1550,
        flowers: 960, sky: 960, notice: 960 })[slide.theme];
      ctx.drawImage(art, 1490 - focus, 0, 1920, 1080);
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
    ctx.fillStyle = accent;
    ctx.fillRect((slide.url ? 740 : 960) - 60, 519, 120, 4);
  }
  ctx.restore();
}
