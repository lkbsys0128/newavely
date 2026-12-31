import { editionNames, type Edition } from "./slide-series";
import type { Face, Region, Slide, Theme } from "./slide-design";

export const posterNames: Record<Theme, readonly [string, string]> = {
  ...editionNames,
  sky: ["예배 환영 · 파도 판화", "Welcome · Ocean print"],
  desk: ["새가족 안내 · 초대권", "Information · Ticket"],
  flowers: ["새가족 환영 · 꽃 한 송이", "Greeting · Wildflowers"],
  night: ["예배 · 겨울밤", "Worship · Winter sky"],
  group: ["순 모임 · 함께하는 식탁", "Groups · Shared table"],
  trip: ["MT · 여행 포스터", "Retreat · Travel poster"],
  letter: ["감사 · 손편지", "Thanks · Handwritten note"],
  notice: ["일반 안내 · 파도", "Notice · Wave"],
};

export const posterFaces: Record<Exclude<Theme, Edition>, Face[]> = {
  sky: ["halla"], desk: ["dohy"], flowers: ["gowun"], night: ["date", "serif"],
  group: ["dohy"], trip: ["jalnan"], letter: ["brush"], notice: [],
};

const blue = "#0c2b50", brick = "#a1381e", green = "#153828", cream = "#fff4dd";
const guestList = (text: string) => {
  const names = text.trim().split(/[,、·\n]/).map(v => v.trim());
  return names.length <= 5 && names.every(n => /^[가-힣]{2,4}$/.test(n)) ? names : [];
};
function guests(body: string) {
  const names = guestList(body);
  const pitch = Math.min(507, 1660 / names.length);
  return names.map((name, i) => ({
    name, x: 960 + (i - (names.length - 1) / 2) * pitch, width: pitch - 32,
    size: Math.min(94, Math.floor((pitch - 36) / 4.25)),
  }));
}
const schedule = /^(\d{1,2}월\s*\d{1,2}일)\s+([^\n]+)\n([^\n]+)(?:\n([^\n]+))?$/;
const calendar = /^(\d{1,2})월\s*(\d{1,2})일$/;

// Each field gets an independent measured box. Only split complete patterns, so
// manual edits, qualifiers and additional lines cannot be silently discarded.
export function posterRegions({ theme, title, body, posterDay, phase }: Slide) {
  const boxes: Region[] = [];
  const [first, ...tail] = body.trim().split(/\r?\n/);
  const detail = tail.join("\n").trim();
  function add(text: string, x: number, y: number, width: number, height: number,
    max: number, face: Face, color: string, min = 48, tracking = -.033, centered = true) {
    if (text) boxes.push({ text, x, y, width, height, max, min, face, color, tracking, centered });
  }
  switch (theme) {
    case "sky":
      add((posterDay ?? "").replaceAll("-", ". "), 960, 144, 366, 64, 44, "body", brick, 42, .08);
      add(title, 960, 319, 1280, 212, 155, "halla", blue, 78);
      add(body, 960, 505, 1400, 128, 54, "body", blue);
      break;
    case "desk": {
      add(title, 751, 333, 1034, 240, 132, "dohy", blue, 76);
      // On a ticket, use the actual time as the stub. No default time is assumed.
      const visit = first.match(/^(예배\s*[전후])\s+(.+웰컴팀.+)$/);
      if (visit && tail.length === 2 && tail.every(s => s.trim())) {
        add(tail[0], 751, 604, 1062, 90, 55, "body", blue);
        add(visit[2], 751, 705, 1062, 94, 65, "bold", brick);
        add(tail[1], 751, 807, 1062, 90, 57, "body", blue);
        add(visit[1], 1594, 750, 336, 164, 75, "bold", blue);
      } else {
        add(body, 751, 688, 1062, 358, 60, "body", blue);
      }
      break;
    }
    case "flowers": {
      const greeting = title.match(/^(.+새가족을)\s+(환영합니다[.!]?)$/);
      if (greeting) {
        add(greeting[1], 960, 120, 1540, 104, 54, "body", green);
        add(greeting[2], 960, 275, 1400, 180, 145, "gowun", green, 76);
      } else add(title, 960, 224, 1510, 282, 134, "gowun", green, 76);
      const list = guests(body);
      for (const { name, x, width, size } of list) add(name, x, 910, width, 128, size, "bold", green, size, .023);
      if (!list.length) add(body, 960, 901, 1570, 182, 65, "body", green);
      break;
    }
    case "night": {
      const date = detail && first.match(calendar);
      if (date) {
        add(date[1], 276, 273, 205, 205, 193, "date", "#ffda91", 92);
        add(date[2], 548, 273, 205, 205, 193, "date", "#ffda91", 92);
      } else if (detail) add(first, 172, 268, 1100, 202, 95, "body", "#ffda91", 52, -.02, false);
      add(title, 168, detail ? 519 : 418, 1100, detail ? 258 : 442, 152, "serif", cream, 76, -.036, false);
      const info = detail.match(/^(.+)\s{2,}·\s{2,}(.+)$/);
      if (info && info[2].length <= 5) {
        add(info[1].trim(), 177, 781, 680, 155, 72, "body", cream, 48, -.033, false);
        add(info[2], 1020, 781, 264, 155, 70, "body", cream);
      } else add(detail || first, 176, 779, 1000, 160, 68, "body", cream, 48, -.033, false);
      break;
    }
    case "group":
      add(title, 960, 357, 1000, 170, 135, "dohy", green, 76);
      add(first, 960, detail ? 514 : 601, 1080, detail ? 126 : 243, 72, "bold", brick);
      add(detail, 955, 667, 1060, 149, 52, "body", green);
      break;
    case "trip": {
      add(title, 970, 141, 1160, 174, 139, "jalnan", cream, 76);
      const facts = body.trim().match(schedule);
      if (facts) {
        add(facts[1], 272, 974, 302, 120, 73, "bold", blue);
        add(facts[2], 692, 974, 454, 120, 64, "bold", blue);
        add(facts[3], 1086, 974, 252, 120, 62, "bold", blue);
        add(facts[4], 1520, 974, 570, 126, 56, "bold", brick);
      } else add(body, 960, 974, 1670, 128, 61, "body", blue);
      break;
    }
    case "letter": {
      const closing = title.match(/^(.+님)의 마지막 인사$/);
      const thanks = body.match(/^((?:\d{4}년 )?(?:한 해 동안 )?)섬겨 주셔서 감사합니다\.?$/);
      if (closing && thanks) {
        add(thanks[1] + "섬겨 주신", 932, 303, 1150, 90, 58, "body", "#432813");
        add(closing[1] + ",", 932, 415, 1110, 111, 82, "bold", "#432813");
        add("감사합니다", 935, 605, 1050, 226, 210, "brush", "#77250e", 100);
        add(phase === "end" ? "예배 후 마지막 인사를 전합니다." : "마지막 인사를 전합니다.", 935, 811, 1100, 99, 53, "body", "#432813");
      } else {
        add(title, 922, 361, 1150, 286, 156, "brush", "#77250e", 76);
        add(body, 922, 695, 1150, 310, 59, "body", "#432813");
      }
      break;
    }
  }
  return { boxes, qr: [] };
}

export function paintPoster(ctx: CanvasRenderingContext2D, slide: Slide, art: HTMLImageElement) {
  const { theme, body } = slide;
  const list = theme === "flowers" ? guests(body) : [];
  if (list.length && list.length !== 3) {
    // Reuse the unprinted top margin and crop individual blooms from the local print.
    ctx.drawImage(art, 0, 0, 1920, 360, 0, 0, 1920, 1080);
    list.forEach(({ x }, i) => {
      const source = 453 + 507 * (i % 3);
      ctx.drawImage(art, source - 160, 404, 320, 400, x - 160, 404, 320, 400);
    });
  } else ctx.drawImage(art, 0, 0, 1920, 1080);
  function rule(x: number, y: number, end: number, bottom: number, color: string, weight = 3) {
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(end, bottom);
    ctx.stroke();
  }
  if (theme === "sky") {
    rule(658, 143, 760, 143, brick, 2);
    rule(1160, 143, 1262, 143, brick, 2);
  }
  if (theme === "night" && body.trim().includes("\n") && calendar.test(body.trim().split(/\r?\n/)[0])) {
    rule(374, 351, 442, 194, "#ffda91", 4);
  }
  if (theme === "trip" && schedule.test(body.trim())) {
    for (const x of [445, 939, 1222]) rule(x, 932, x, 1016, "#c4804a");
  }
  if (theme === "letter") {
    ctx.translate(942, 540);
    ctx.rotate(-.052);
    ctx.translate(-960, -540);
  }
}
