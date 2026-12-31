import type { AnnouncementRow } from "@/lib/announcements";

export const themes = {
  sky: ["예배 환영 · 하늘", "Welcome · Sky"],
  desk: ["새가족 안내 · 웰컴팀", "Information · Welcome team"],
  flowers: ["새가족 환영 · 꽃다발", "Greeting · Flowers"],
  night: ["예배 · 십자가", "Worship · Cross"],
  group: ["순 모임 · 테이블", "Groups · Table"],
  trip: ["MT · 캠프", "Retreat · Camp"],
  letter: ["감사 · 편지", "Thanks · Letter"],
  notice: ["일반 안내 · 파도", "Notice · Wave"],
} as const;
export type Theme = keyof typeof themes;
export type Slide = {
  title: string; body: string; theme: Theme; url: string;
  phase: "start" | "end"; review: boolean; checked: boolean;
};

export function suggest(title: string, category = ""): Theme {
  const s = (title + " " + category).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  if (/새가족|새신자|newcomer/.test(s)) {
    if (/만찬/.test(s)) return "group";
    return /환영|소개|수료|welcome/.test(s) ? "flowers" : "desk";
  }
  if (/송별|인사드|팀장.*인사|감사인사|축복|farewell/.test(s)) return "letter";
  if (/예배환영|환영인사|welcometo|^환영|^welcome/.test(s)) return "sky";
  if (/기도회|예배|송구영신|성찬|부활절|worship|prayer/.test(s)) return "night";
  if (/순배정|순편성|순모임|친교|소그룹|smallgroup/.test(s)) return "group";
  if (/mt|수련회|수양회|캠프|아웃팅|retreat/.test(s)) return "trip";
  if (/생일|축하|결혼|birthday/.test(s)) return "flowers";
  if (/감사|간식|thanks/.test(s)) return "letter";
  return "notice";
}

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

export function prepareSlides(rows: AnnouncementRow[]): Slide[] {
  return (["start", "end"] as const).flatMap(phase =>
    rows.filter(row => row.phase === phase).map(row => ({
      phase, title: row.title, body: row.body, theme: suggest(row.title, row.category),
      url: qrTarget(row.url),
      review: !!row.url || needsReview(row.title, row.body),
      checked: false,
    })));
}

export function wrap(text: string, width: number, measure: (value: string) => number, limit: number) {
  const lines: string[] = [];
  for (const paragraph of text.trim().split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      if (measure(word) > width) {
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
const sans = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
const serif = '"Nanum Myeongjo", "AppleMyungjo", "Batang", "Noto Serif CJK KR", serif';

function fit(ctx: Context, text: string, width: number, height: number, max: number, min: number, count: number, family: string, weight: number) {
  for (let size = max; size >= min; size -= 4) {
    const font = weight + " " + size + "px " + family;
    ctx.font = font;
    const lines = wrap(text, width, value => ctx.measureText(value).width, count);
    const step = Math.round(size * 1.38);
    if (lines && step * lines.length <= height) return { lines, font, step, height: step * lines.length };
  }
  return null;
}

export function layout(ctx: Context, slide: Slide) {
  const { title, body, theme, url } = slide;
  if (!title.trim() || !body.trim() || title.length > 120 || body.length > 600) return null;
  const centered = (theme === "sky" || theme === "letter") && !url;
  const width = centered ? 1460 : url ? 1010 : theme === "night" ? 1210 : 1020;
  const x = centered ? 960 : 128;
  const height = centered || theme === "sky" || theme === "letter" ? 612 : 692;
  const family = theme === "night" || theme === "letter" || theme === "sky" ? serif : sans;
  const highlight = theme === "flowers" || theme === "letter";
  for (let scale = 0; scale <= 6; scale++) {
    const headline = fit(ctx, title, width, height - 120, (highlight ? 128 : 168) - scale * 12, 72, 3, family, 700);
    if (!headline) continue;
    const copy = fit(ctx, body, width, height - headline.height - 46, highlight ? 100 : 72, 48, 8, sans, highlight ? 700 : 500);
    if (copy) {
      const y = (theme === "sky" ? 474 : 535) - (headline.height + copy.height + 46) / 2;
      return { headline, copy, x, y, centered };
    }
  }
  return null;
}

const palettes = {
  desk: ["#fff1c4","#432812","#905219"], flowers: ["#ffebe9","#8e263a","#4b1c2b"],
  group: ["#e6f8ee","#092f2b","#146954"], trip: ["#dfff5f","#101e40","#154794"],
  sky: ["#215fb5","#ffffff","#ffffff"], night: ["#191d40","#fff5de","#ffdda8"],
  letter: ["#efe6d6","#443224","#874634"], notice: ["#e5efff","#163370","#265294"],
};
const art = { desk:0, flowers:1, group:2, trip:3 };
export function needsArt(theme: Theme) { return Object.prototype.hasOwnProperty.call(art, theme); }

function background(ctx: Context, theme: Theme, withQR: boolean, sheet?: HTMLImageElement) {
  const [base,,accent] = palettes[theme];
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1920, 1080);
  function disc(x: number, y: number, radius: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI*2); ctx.fill();
  }
  if (theme === "sky" || theme === "night") {
    const sky = theme === "sky";
    const g = ctx.createLinearGradient(0, 0, 0, 1080);
    g.addColorStop(0, base); g.addColorStop(.72, sky ? "#3479c1" : "#323967");
    g.addColorStop(1, sky ? "#abddfa" : "#ffb477");
    ctx.fillStyle = g; ctx.fillRect(0,0,1920,1080);
    if (sky) {
      for (let i=0; i<3; i++) {
        for (let k=0; k<17; k++) {
          disc(k*135-90, 1030+i*85+Math.sin(k*1.7+i)*38,
            124+Math.abs(k-8)*10, ["#a3cdf4","#d1e8ff","#fffaf0"][i]);
        }
      }
    } else {
      for (let i=1; i<82; i++) disc((i*113)%1920, (i*i*13)%810, i%3+1, "#ffefca66");
      const glow=ctx.createRadialGradient(1550,580,0,1550,580,393);
      glow.addColorStop(0,"#ffbb6655"); glow.addColorStop(1,"#ffbb6600");
      ctx.fillStyle=glow; ctx.fillRect(1140,180,780,810);
      ctx.fillStyle="#ffe7b5"; ctx.fillRect(1534,withQR ? 122 : 249,32,withQR ? 430 : 674); ctx.fillRect(1383,withQR ? 271 : 411,334,31);
    }
  }
  if (theme === "night" || theme === "notice") {
    for (let i=0;i<3;i++) {
      ctx.fillStyle = (theme==="night"?["#434468","#2e3158","#151c39"]:["#adcbfc","#5788de","#224a9d"])[i];
      ctx.beginPath(); ctx.moveTo(0,1000+i*36);
      ctx.bezierCurveTo(900,1140-i*48,1360,672+i*100,1920,876+i*68);
      ctx.lineTo(1920,1080); ctx.lineTo(0,1080); ctx.fill();
    }
  }
  if (theme === "letter") {
    ctx.fillStyle="#fffaf0"; ctx.fillRect(74,66,1772,948);
    ctx.strokeStyle="#c3a985";ctx.lineWidth=2;ctx.strokeRect(94,86,1732,908);
    for (const [x,y] of [[150,160],[1770,920]]) {
      for (let k=0;k<6;k++) disc(x+Math.cos(k*Math.PI/3)*45,y+Math.sin(k*Math.PI/3)*45,34,"#da8c71");
      disc(x,y,21,"#ffda86");
    }
  }
  if (sheet && needsArt(theme)) {
    const n=art[theme as keyof typeof art];
    const s=sheet.width/2;
    ctx.save();
    const size=withQR ? 520 : 708;
    const left=(withQR ? 1540 : 1525)-size/2;
    const top=withQR ? 90 : 186;
    if (theme === "trip") {
      ctx.fillStyle="#ffffff";
      ctx.beginPath();
      ctx.roundRect(left-14,top-14,size+28,size+28,54);
      ctx.fill();
      ctx.clip();
    } else {
      ctx.globalCompositeOperation="multiply";
    }
    ctx.drawImage(sheet,(n%2)*s,Math.floor(n/2)*s,s,s,left,top,size,size);
    ctx.restore();
  }
  ctx.fillStyle=accent;ctx.font="700 38px "+sans;ctx.textAlign="left";
  if (theme==="letter") ctx.textAlign="center";
  ctx.fillText("Newave",theme==="letter"?960:128,theme==="letter"?155:126);
}

// The preview and PNG share this exact 1920 × 1080 drawing pass.
export function drawSlide(ctx: Context, slide: Slide, sheet?: HTMLImageElement, qr?: CanvasImageSource) {
  const block=layout(ctx,slide);
  if (!block) return false;
  if ((needsArt(slide.theme) && !sheet) || (slide.url && !qr)) throw Error("asset");
  const { headline,copy,x,y,centered }=block;
  const [,ink,accent]=palettes[slide.theme];
  ctx.save();
  ctx.textBaseline="middle";
  background(ctx,slide.theme,!!qr,sheet);
  ctx.textAlign=centered?"center":"left";
  function paint(part: typeof headline, top: number, color: string) {
    ctx.font=part.font;ctx.fillStyle=color;
    part.lines.forEach((line,i)=>ctx.fillText(line,x,top+(i+.5)*part.step));
  }
  paint(headline,y,ink);
  paint(copy,y+headline.height+46,accent);
  if (qr) {
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(qr,1380,670,320,320);
  }
  ctx.restore();
  return true;
}
