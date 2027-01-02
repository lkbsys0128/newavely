import { paintCoverLayers } from "./layer-cover";
import { getArt } from "./art-catalog";
import { artRegions, artContrast } from "./art-layout";
import { freeRegions, type Frame } from "./free-layout";
import { editions, suggest, editionNames, editionRegions, isEdition } from "./slide-series";
import { alternateRegions, paintAlternate, type Composition } from "./slide-variants";
import { posterRegions, posterFaces, paintPoster } from "./slide-posters";
import type { AnnouncementRow } from "@/lib/announcements";

export const themes = {
  sky: ["1A · 예배 환영 · 하늘", "1A · Welcome · Sky"],
  desk: ["2B · 새가족 안내 · 웰컴팀", "2B · Information · Welcome team"],
  flowers: ["3C · 새가족 환영 · 입체 꽃", "3C · Greeting · Flowers"],
  night: ["4A · 예배 · 노을", "4A · Worship · Cross"],
  trip: ["5C · MT · 여행 가방", "5C · Retreat · Duffel"],
  group: ["6A · 순 모임 · 식탁", "6A · Groups · Table"],
  letter: ["7A · 감사 · 바다", "7A · Thanks · Sea"],
  ...editionNames,
  notice: ["일반 안내 · 파도", "Notice · Wave"],
} as const;
export type Theme = keyof typeof themes;
export type Slide = {
  artId?: number; frame?: Frame; finished?: string; miri?: string;
  title: string; body: string; theme: Theme; url: string;
  posterDay?: string; composition?: Composition; photo?: string;
  typography?: "bulletin";
  phase: "start" | "end"; review: boolean; checked: boolean;
};

export { suggest };

export function qrTarget(value: string) {
  try {
    const link = new URL(value);
    return link.protocol === "https:" && !link.username && !link.password &&
      link.href.length <= 300 ? link.href : "";
  } catch { return ""; }
}

export function needsReview(title: string, body: string) {
  return /교적부|내부용|구두\s*전용|개인적|이번\s*주\s*없음|https?:|QR|@|\d{3}[- ]?\d{3,4}[- ]?\d{4}/i.test(title + " " + body);
}

export function prepareSlides(rows: AnnouncementRow[], posterDay?: string): Slide[] {
  return (["start", "end"] as const).flatMap(phase =>
    rows.filter(row => row.phase === phase).map(row => {
      const theme = suggest(row.title, row.category);
      return {
        phase, posterDay, title: row.title, body: row.body, theme,
        url: qrTarget(row.url),
        review: !!row.url || needsReview(row.title, row.body) || theme === "flowers",
        checked: false,
      };
    }));
}

// Measure short schedule and venue phrases as a unit at each font size.
// Never invent a break inside a name or leave a separator alone on a line.
function units(text:string) {
  const tokens=text.trim().split(/\s+/);
  const parts:string[]=[];
  for(const word of tokens) {
    const last=parts[parts.length-1]??"";
    const join=/(?:^| )(?:오전|오후|저녁|아침|새벽)$/.test(last) && /^\d{1,2}(?:시|:)/.test(word)
      || /\d시$/.test(last) && /^\d{1,2}분/.test(word)
      || /\d월$/.test(last) && /^\d{1,2}일/.test(word)
      || /(?:빌딩|강의실|건물|교실|세미나실|룸|room|building)$/i.test(last) && /^[A-Z0-9]/i.test(word)
      || /^\d{1,2}(?::\d\d)?$/.test(last) && /^(?:am|pm)$/i.test(word)
      || /^[·•]$/.test(word) && !!last;
    if(join) parts[parts.length-1]+=" "+word;
    else parts.push(word);
  }
  return parts;
}

export function wrap(text: string, width: number, measure: (value: string) => number, limit: number) {
  const lines: string[] = [];
  for (const paragraph of text.trim().split(/\r?\n/)) {
    let line = "";
    for (const word of units(paragraph)) {
      const next = line ? line + " " + word : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      if (measure(word) > width) {
        if (word.includes(" ") || /^[가-힣]{2,4}$/.test(word) || /^\d+(?:시|분|월|일|:)/.test(word)) return null;
        line = "";
        for (const char of Array.from(word)) {
          if (measure(line + char) > width) { lines.push(line); line = ""; }
          line += char;
          if (lines.length > limit) return null;
        }
      }
      if (lines.length > limit) return null;
    }
    lines.push(line);
    if (lines.length > limit) return null;
  }
  return lines;
}

type Context = CanvasRenderingContext2D;

// The template follows the subject, never the position in a particular week's list.
const faces = {
  halla: "400", dohy: "400", gowun: "700", date: "400", jalnan: "400", brush: "400",
  body: "600", bold: "800", serif: "800", round: "400", italic: "italic 400", poster: "900",
};
const families = {
  halla: "NWHalla", dohy: "NWDohyeon", gowun: "NWGowun", date: "NWDate", jalnan: "NWJalnan", brush: "NWBrush",
  body: "NWBody", bold: "NWBody", serif: "NWSerif", round: "NWRound", italic: "NWItalic", poster: "NWPoster",
};
export type Face = keyof typeof faces;
export const font = (face: Face, size: number) => faces[face] + " " + size + "px " + families[face];
const extraFace: Partial<Record<Theme, Face[]>> = {
  sky: ["italic"], desk: ["round"], night: ["italic", "serif"],
  trip: ["poster"], group: ["italic","serif"], letter: ["italic","serif"],
};
// QR and large text use their dedicated high-contrast layouts and artwork.
export function usesPoster(slide: Slide, sanctuary: boolean) {
  return !!slide.posterDay && !sanctuary && !slide.url && slide.theme !== "notice";
}
export function slideFonts(theme: Theme, print = false) {
  if (isEdition(theme)) {
    const { face, mark } = editions[theme];
    return [font("body", 64), font(face, 64), font(mark, 64)];
  }
  if (print) return ["body" as const, ...posterFaces[theme]].map(face => font(face, 64));
  return ["body" as const, ...(extraFace[theme] ?? [])].map(face => font(face, 64));
}
export function needsArt(theme: Theme) { return theme !== "notice"; }

export function screenSlide(slide: Slide): Slide {
  const title = slide.title.trim();
  if (usesPoster(slide, false)) {
    if (slide.theme === "sky" && /^예배\s*환영$/.test(title)) return { ...slide, title: "뉴웨이브 주일예배" };
    if (slide.theme === "desk" && /^새가족\s*등록$/.test(title)) return { ...slide, title: "새가족 등록 안내" };
    if (slide.theme === "trip" && /^MT$/i.test(title)) return { ...slide, title: "뉴웨이브 MT" };
    return slide;
  }
  if (slide.theme === "sky" && /^예배\s*환영$/.test(title)) return { ...slide, title: "Welcome" };
  if (slide.theme === "trip" && /^뉴웨이브\s*MT$/i.test(title)) return { ...slide, title: "NEWAVE MT" };
  return slide;
}

const cream = "#fffbee", pine = "#104938", navy = "#0b1a59";
export type Region = {
  ornament?: "stamp" | "rule" | "italic";
  text: string; x: number; y: number; width: number; height: number;
  max: number; min: number; face: Face; color: string; tracking: number; centered: boolean;
};

function flowerCopy(title: string, body: string) {
  const parts = body.trim().match(/^([\s\S]*?)\s*[(（]([가-힣,、·\s]+)[)）]$/);
  const names = (parts?.[2] ?? body).trim().split(/[,、·\n]/).map(v => v.trim());
  const list = names.every(n => /^[가-힣]{2,4}$/.test(n));
  const intro = list && parts?.[1] ? title + "\n" + parts[1] : title;
  return { intro, list, copy: list ? names.join("\n") : body };
}

// Large-screen output uses the same 16:9 artwork but reserves a clear border.
// Never reduce a line below 84 px to squeeze a speaking script into the frame.
function sanctuaryRegions({ theme, title, body, url }: Slide) {
  const boxes: Region[] = [];
  const [first, ...rest] = body.trim().split(/\r?\n/);
  const detail = rest.join("\n").trim();
  const white = "#ffffff";
  let qr = [1460, 633, 336];
  function add(text: string, x: number, y: number, width: number, height: number,
    max: number, face: Face, color: string, min = 84, centered = false) {
    if (text) boxes.push({ text, x, y, width, height, max, min, face, color, tracking: -.025, centered });
  }
  switch (theme) {
    case "sky": {
      const x = url ? 763 : 960, w = url ? 1260 : 1650;
      const latin = /^[a-z '!]+$/i.test(title);
      add(title, x, 333, w, 405, latin ? 365 : 186, latin ? "italic" : "bold", "#fff2c9", 110, true);
      add(body, x, 679, w, 312, 112, "bold", white, 84, true);
      break;
    }
    case "desk":
    case "group": {
      const desk = theme === "desk";
      const x = desk ? 830 : 857, w = 1798 - x;
      qr = [132, 628, 340];
      add(title, x, 248, w, 297, desk ? 174 : 150, desk ? "round" : "serif", "#0b382a", 110);
      add(first, x, detail ? 516 : 669, w, detail ? 250 : 480, desk ? 96 : 114, "bold", desk ? "#87200b" : "#10392c");
      add(detail, x, 822, w, 287, 96, "bold", "#10392c");
      break;
    }
    case "flowers": {
      qr = [125, 628, 340];
      const { intro, copy, list } = flowerCopy(title, body);
      add(intro, 1040, 194, 755, 218, 120, "bold", "#ffdaec");
      add(copy, 1040, 648, 755, 654, list ? 208 : 118, "bold", "#fff3cf");
      if (list) boxes[boxes.length - 1].tracking = .025;
      break;
    }
    case "night": {
      qr = [1452, 100, 340];
      const date = detail ? null : body.match(/^(\d{1,2}월\s*\d{1,2}일)\s+(.+)$/);
      const sub = detail || date?.[2] || "";
      add(title, 140, 283, 1270, 355, 204, "serif", white, 110);
      add(date?.[1] ?? first, 140, sub ? 596 : 700, 1270, sub ? 202 : 409, 145, "bold", "#ffe09d");
      add(sub, 140, 816, 1270, 218, 115, "bold", white);
      break;
    }
    case "trip": {
      qr = [1450, 621, 340];
      if (/^newave mt$/i.test(title.trim())) {
        add("NEWAVE", 124, 204, 829, 230, 232, "poster", navy, 110);
        add("MT", 124, 510, 805, 365, 433, "poster", navy, 110);
      } else {
        add(title, 124, 396, 837, 587, 220, "bold", navy, 110);
      }
      const end = url ? 1400 : 1795;
      const split = url ? 811 : 966;
      add(first, 124, 869, detail ? split - 169 : end - 124, 232, 116, "bold", "#eeff9d");
      add(detail, split, 869, end - split, 232, 102, "bold", white);
      break;
    }
    case "letter":
      add("With gratitude", 137, 165, 1200, 167, 132, "italic", "#ffe2ad");
      add(title, 137, 473, 1240, 399, 160, "serif", white, 110);
      add(body, 137, 836, 1255, 258, 105, "bold", white);
      break;
    case "notice":
      add(title, 138, 274, url ? 1260 : 1644, 329, 176, "bold", "#102c62", 110);
      add(body, 138, 648, url ? 1260 : 1644, 384, 114, "bold", "#163370");
      break;
  }
  return { boxes, qr };
}

function projectionContrast(ctx: Context, theme: Theme, art?: HTMLImageElement) {
  if (theme === "trip" && art) {
    // Lift the artwork with its band so the bag stays clear of the information.
    ctx.drawImage(art, 0, 0, 1920, 780, 0, 0, 1920, 716);
    ctx.fillStyle = navy;
    ctx.fillRect(0, 716, 1920, 364);
  } else if (theme === "sky" || theme === "night" || theme === "letter") {
    const sky = theme === "sky";
    const shade = ctx.createLinearGradient(0, 0, sky ? 0 : 1850, sky ? 1080 : 0);
    shade.addColorStop(0, sky ? "#051e4938" : "#04132796");
    shade.addColorStop(.70, sky ? "#051e4999" : "#04132780");
    shade.addColorStop(1, "#04132700");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1920, 1080);
  }
}

// Coordinates are optical centers on a 1920 × 1080 artboard. Use separate boxes for
// the key fact and supporting details so one long line cannot displace the other.
function regions({ theme, title, body, url }: Slide) {
  const boxes: Region[] = [];
  function add(text: string, x: number, y: number, width: number, height: number,
    max: number, min: number, face: Face, color: string, tracking = -.035, centered = false) {
    if (text) boxes.push({ text, x, y, width, height, max, min, face, color, tracking, centered });
  }
  const [first, ...rest] = body.trim().split(/\r?\n/);
  const detail = rest.join("\n").trim();
  let qr = [1536, 701, 282];
  switch (theme) {
    case "sky": {
      const x = url ? 795 : 960, w = url ? 1320 : 1700;
      add("NEWAVE   SUNDAY   SERVICE", x, 132, w, 72, 38, 36, "body", cream, .16, true);
      const latin = /^[a-z '!]+$/i.test(title);
      add(title, x, 401, w, 380, latin ? 275 : 156, 72, latin ? "italic" : "bold", "#fff3d2", -.047, true);
      add(body, x, 657, w, 186, 60, 48, "body", cream, -.024, true);
      break;
    }
    case "desk": {
      qr = [110, 690, 288];
      const greeting = /^(?:새가족|새신자)(?:등록)?(?:안내)?$/.test(title.replace(/\s/g, ""));
      if (greeting) add(title, 881, 148, 935, 135, 57, 48, "bold", pine);
      add(greeting ? "처음 오셨나요?" : title, 875, greeting ? 342 : 277, 963,
        greeting ? 220 : 348, 123, 72, "round", pine, -.027);
      add(first, 882, detail ? 567 : 704, 934, detail ? 205 : 474, 63, 48, "bold", "#9d2515");
      add(detail, 882, 835, 934, 300, 55, 48, "body", pine);
      break;
    }
    case "flowers": {
      qr = [108, 701, 280];
      const { intro, copy, list } = flowerCopy(title, body);
      add(intro, 1020, list ? 153 : 255, 811, list ? 188 : 360,
        list ? 55 : 122, list ? 48 : 72, "bold", "#ffcae5", -.022);
      add(copy, 1016, list ? 597 : 723, 813, list ? 716 : 517,
        list ? 168 : 76, 48, "bold", "#ffefca", list ? .039 : -.032);
      break;
    }
    case "night": {
      const date = detail ? null : body.match(/^(\d{1,2}월\s*\d{1,2}일)\s+(.+)$/);
      const sub = detail || date?.[2] || "";
      add(/송구영신/.test(title) ? "New Year’s Eve" : /기도/.test(title) ? "Prayer" : "Worship",
        115, 163, 1170, 140, 105, 72, "italic", "#ffcb95", -.015);
      add(title, 103, 397, 1200, 292, 157, 72, "serif", cream, -.058);
      add(date?.[1] ?? first, 115, sub ? 634 : 724, 1220, sub ? 158 : 333, 80, 48, "bold", "#ffe1ab");
      add(sub, 115, 807, 1220, 183, 66, 48, "body", cream, -.022);
      qr = [1350, 105, 282];
      break;
    }
    case "trip": {
      if (/^newave mt$/i.test(title.trim())) {
        add("NEWAVE", 136, 230, 809, 245, 183, 96, "poster", navy, -.028);
        add("MT", 136, 512, 760, 335, 320, 96, "poster", navy, -.033);
      } else {
        add(title, 90, 394, 855, 630, 170, 72, "bold", navy, -.05);
      }
      const end = url ? 1480 : 1820;
      add(first, 128, 925, detail ? 782 : end - 128, 224, 76, 48, "bold", "#eeff9d", -.028);
      add(detail, 971, 925, end - 971, 224, 56, 48, "body", cream);
      qr = [1544, 739, 280];
      break;
    }
    case "group": {
      qr = [108, 700, 282];
      const year = (title + " " + body).match(/\b20\d{2}(?=년)/)?.[0];
      add(year || "Newave", 910, 155, 900, 154, 94, 72, "italic", "#455d3b", .005);
      add(title, 905, 355, 906, 227, 113, 72, "serif", "#163e2b", -.061);
      add(first, 911, detail ? 574 : 720, 913, detail ? 201 : 440, 69, 48, "bold", "#113b31", -.041);
      add(detail, 912, 839, 910, 302, 56, 48, "body", "#183c2b");
      break;
    }
    case "letter":
      add("With gratitude", 113, 189, 1190, 180, 110, 72, "italic", "#ffe2ad", -.024);
      add(title, 108, 515, 995, 412, 128, 72, "serif", cream, -.055);
      add(body, 117, 866, 1325, 250, 57, 48, "body", cream, -.028);
      break;
    case "notice":
      add("Newave", 128, 144, 1100, 99, 60, 48, "bold", "#265294");
      add(title, 128, 359, url ? 1290 : 1640, 302, 133, 72, "bold", "#163370");
      add(body, 128, 686, url ? 1290 : 1640, 318, 62, 48, "body", "#265294");
      break;
  }
  return { boxes, qr };
}

// Balance two-line display titles without moving a manual line break.
function balance(text: string, lines: string[], measure: (s: string) => number) {
  if (lines.length !== 2 || /[\r\n]/.test(text)) return lines;
  let best = lines;
  let widest = Math.max(...lines.map(measure));
  const words=units(text);
  for (let i=1;i<words.length;i++) {
    const pair = [words.slice(0,i).join(" "), words.slice(i).join(" ")];
    const width = Math.max(...pair.map(measure));
    if (pair.every(Boolean) && width < widest) {
      best = pair;
      widest = width;
    }
  }
  return best;
}

function fit(ctx: Context, box: Region, typography?: Slide["typography"]) {
  const { text, width, height, face, min, tracking } = box;
  // A slightly smaller line is preferable to dangling punctuation. Retain
  // the first legible layout if no smaller size can avoid it.
  let fallback;
  for (let size = box.max; ; size = Math.max(min, size - 3)) {
    const family = typography === "bulletin"
      ? `${face === "body" ? 400 : 700} ${size}px BulletinSans, sans-serif`
      : font(face, size) + ", NWBody, sans-serif";
    const spacing = size * tracking + "px";
    ctx.font = family;
    ctx.letterSpacing = spacing;
    const measure = (s: string) => {
      const m = ctx.measureText(s);
      return Math.max(m.width, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) || 0);
    };
    const step = Math.round(size * (tracking > 0 ? 1.15 : 1.34));
    const wrapped = wrap(text, width, measure, 1 + Math.floor(height / step));
    const lines = wrapped && (face === "serif" || box.min >= 84) ? balance(text, wrapped, measure) : wrapped;
    if (lines && lines.every(line => measure(line) <= width)) {
      const positions = lines.map((line, i) => {
        const m = ctx.measureText(line);
        const ink = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width;
        const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || size;
        const dy = (i - (lines.length - 1) / 2) * step;
        return {
          line, fits: Math.abs(dy) * 2 + h <= height,
          x: box.x + (m.actualBoundingBoxLeft || 0) - (box.centered ? ink / 2 : 0),
          y: box.y + dy + ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) || 0) / 2,
        };
      });
      if (positions.every(p => p.fits)) {
        const result={ family, spacing, color: box.color, positions, ornament:box.ornament, center:box.y };
        if (!lines.some(line=>/[·•]$/.test(line))) return result;
        fallback ??= result;
      }
    }
    if (size === min) return fallback ?? null;
  }
}

export function textRegions(slide:Slide,sanctuary:boolean) {
  if (slide.frame) return freeRegions(slide);
  const art = slide.artId && getArt(slide.artId);
  if (art && (!slide.composition || slide.composition === "print")) return artRegions(slide,art,sanctuary);
  return slide.composition && slide.composition !== "print" ? alternateRegions(slide, sanctuary)
    : isEdition(slide.theme) ? editionRegions(slide, slide.theme, sanctuary)
    : usesPoster(slide, sanctuary) ? posterRegions(slide)
    : sanctuary ? sanctuaryRegions(slide) : regions(slide);
}

export function layout(ctx: Context, slide: Slide, sanctuary = false) {
  const { title, body } = slide;
  if (title.length > 120 || body.length > (slide.frame ? 10000 : 600)) return null;
  if (slide.frame ? !(title.trim() || body.trim()) : !title.trim() || !body.trim()) return null;
  const { boxes, qr } = textRegions(slide,sanctuary);
  const parts = [];
  for (const box of boxes) {
    if (box.width <= 0 || box.height <= 0) return null;
    const fitted = fit(ctx, box, slide.typography);
    if (!fitted) return null;
    parts.push(fitted);
  }
  return { parts, qr };
}

function wave(ctx: Context) {
  ctx.fillStyle = "#e5efff";
  ctx.fillRect(0, 0, 1920, 1080);
  ["#adcbfc", "#5788de", "#224a9d"].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 1000 + i * 36);
    ctx.bezierCurveTo(900, 1140 - i * 48, 1360, 752 + i * 100, 1920, 896 + i * 68);
    ctx.lineTo(1920, 1080);
    ctx.lineTo(0, 1080);
    ctx.fill();
  });
}

// The preview and PNG share this exact 1920 × 1080 drawing pass.
export function drawSlide(ctx: Context, slide: Slide, art?: HTMLImageElement, qr?: CanvasImageSource, sanctuary = false, preview = false, foreground?: HTMLImageElement) {
  const block = layout(ctx, slide, sanctuary);
  if (!block && !preview) return false;
  const design = slide.artId && getArt(slide.artId);
  const cover = slide.frame?.cover;
  if ((cover ? !foreground : !art && (design ? design.id !== 100 : needsArt(slide.theme))) || (slide.url && !qr)) throw Error("asset");
  ctx.save();
  const alternate = slide.composition && slide.composition !== "print";
  if (cover && foreground) paintCoverLayers(ctx,cover,foreground,font(cover.face,400),art);
  else if (alternate) paintAlternate(ctx, slide, art);
  else if (design) {
    if (art) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(art, 0, 0, 1920, 1080);
      if (!slide.frame) artContrast(ctx, design, sanctuary);
    } else wave(ctx);
  }
  else if (art && !slide.frame && usesPoster(slide, sanctuary)) paintPoster(ctx, slide, art);
  else if (art) ctx.drawImage(art, 0, 0, 1920, 1080);
  else wave(ctx);
  if (slide.frame?.light) {
    ctx.save();
    ctx.globalAlpha = Math.abs(slide.frame.light) / 100;
    ctx.fillStyle = slide.frame.light < 0 ? "#081425" : "#fffcf5";
    ctx.fillRect(0,0,1920,1080);
    ctx.restore();
  } else if (!design && !slide.frame && sanctuary && !alternate && !isEdition(slide.theme)) projectionContrast(ctx, slide.theme, art);
  // Show the blocks that still fit while editing. Never export a partial slide.
  const visible = block ?? (() => {
    const { boxes, qr } = textRegions(slide,sanctuary);
    const parts = boxes.flatMap(box => {
      const part = box.width > 0 && box.height > 0 && fit(ctx,box);
      return part ? [part] : [];
    });
    return {parts,qr};
  })();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  for (const part of visible.parts) {
    ctx.font = part.family;
    ctx.letterSpacing = part.spacing;
    ctx.fillStyle = part.color;
    for (const { line, x, y } of part.positions) {
      if (part.ornament === "stamp" && part.positions.length === 1) {
        const width = ctx.measureText(line).width;
        ctx.save();
        ctx.translate(x + width/2, part.center);
        ctx.rotate(-.04);
        ctx.fillRect(-width/2-21,-31,width+42,62);
        ctx.fillStyle = ["#FFF7E5","#FFE5A0","#FFD9E9"].includes(part.color) ? "#102348" : "#FFF7E5";
        ctx.fillText(line,-width/2,y-part.center);
        ctx.restore();
      } else {
        if (part.ornament === "rule" && part.positions.length === 1) {
          const end = x + ctx.measureText(line).width;
          if (end < 1730) ctx.fillRect(end+20,part.center-2,78,4);
          if (x > 230) ctx.fillRect(x-98,part.center-2,78,4);
        }
        ctx.fillText(line,x,y);
      }
    }
  }
  if (qr && slide.url) {
    const [x, y, size] = visible.qr;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, x, y, size, size);
  }
  ctx.restore();
  return !!block;
}
