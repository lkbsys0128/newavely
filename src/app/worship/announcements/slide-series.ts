import type { Face, Region, Slide, Theme } from "./slide-design";

// Each poster has its own type pairing, artwork focal point and spot colours.
// Coordinates are on the 1920 × 1080 master, including the phone thumbnails.
export const editions = {
  dawn:     { names: ["기도회 · 첫빛", "Prayer · First light"], face: "serif", mark: "italic", ink: "#121e4c", paper: "#fff0d8", spot: "#973555", focus: 960 },
  scripture:{ names: ["성경 읽기 · 펼친 책", "Scripture · Open book"], face: "halla", mark: "poster", ink: "#102d76", paper: "#ffdf73", spot: "#8e2719", focus: 965 },
  recruit:  { names: ["모집 · 확성기", "Volunteer · Megaphone"], face: "dohy", mark: "poster", ink: "#0d2d59", paper: "#ffd2c9", spot: "#a22718", focus: 1450 },
  mission:  { names: ["선교 · 종이비행기", "Mission · Paper plane"], face: "jalnan", mark: "poster", ink: "#072d8d", paper: "#fff6d5", spot: "#945009", focus: 390 },
  course:   { names: ["양육 · 빛의 계단", "Study · Steps"], face: "gowun", mark: "date", ink: "#402018", paper: "#ffe1cc", spot: "#6e3127", focus: 1538 },
  birthday: { names: ["생일 · 체리 케이크", "Birthday · Cherry cake"], face: "round", mark: "italic", ink: "#68182c", paper: "#c3eaf2", spot: "#143663", focus: 963 },
  table:    { names: ["간식과 만찬 · 식탁", "Fellowship · Table"], face: "brush", mark: "italic", ink: "#123428", paper: "#fff1ce", spot: "#924420", focus: 385 },
  giving:   { names: ["헌금과 나눔 · 두 손", "Giving · Open hands"], face: "serif", mark: "italic", ink: "#183973", paper: "#fff1dc", spot: "#a43120", focus: 455 },
} as const;
export type Edition = keyof typeof editions;
export const editionNames = Object.fromEntries(
  Object.entries(editions).map(([id, edition]) => [id, edition.names])
) as Record<Edition, readonly [string, string]>;
export function isEdition(theme: string): theme is Edition {
  return Object.hasOwn(editions, theme);
}

export function editionFor(title: string): Edition | undefined {
  const s = title.normalize("NFKC").replace(/\s/g, "").toLowerCase();
  // Keep the short, unqualified prayer title on the calendar print.
  if (s === "기도회") return;
  if (/생일|birthday/.test(s)) return "birthday";
  if (/기도회|새벽기도|중보기도|토요기도|수요기도|연합기도|prayer/.test(s)) return "dawn";
  if (/성경통독|성경완독|성경읽기|성경퀴즈|사경회|biblereading/.test(s)) return "scripture";
  if (/간식|스낵|만찬|식사교제|feast|snacks?|luncheon/.test(s)) return "table";
  if (/헌금|구제|후원|성탄선물|offering|giving/.test(s)) return "giving";
  if (/제자양육|양육강좌|일대일|미션에센셜|강좌|특강|컨퍼런스|discipleship|seminar/.test(s)) return "course";
  if (/선교|아웃리치|비전트립|outreach|missiontrip/.test(s)) return "mission";
  if (/리크루팅|모집|봉사자|recruit|volunteer/.test(s)) return "recruit";
}

// Work around the photographed objects. The QR stays in an independent square,
// and large text drops the decorative English line to recover vertical space.
export function editionRegions(slide: Slide, theme: Edition, large: boolean) {
  const { title, body, url } = slide;
  const { ink, paper, spot, face, mark } = editions[theme];
  const boxes: Region[] = [];
  let qr: number[] = [];
  const add = (text: string, x: number, y: number, width: number, height: number,
    max: number, min: number, style: Face, color: string, centered: boolean, tracking = -.026) =>
    boxes.push({ text, x, y, width, height, max, min, face: style, color, centered, tracking });
  const headMin = large ? 84 : 68;
  const bodyMin = large ? 84 : 46;
  const bodyMax = large ? 94 : 60;

  if (theme === "dawn" || theme === "scripture" || theme === "birthday") {
    const prayer = theme === "dawn";
    const book = theme === "scripture";
    const color = prayer ? paper : ink;
    const x = url ? 770 : 960;
    const width = url ? 1180 : prayer ? 1590 : 1430;
    if (url) qr = [1446, 130, 336];
    if (!large) add(prayer ? "Prayer" : book ? "THE WORD" : "Happy Birthday", x, 119, width, 94,
      book ? 46 : 83, 42, mark, prayer ? "#ffd7af" : book ? spot : "#a11724", true, book ? .13 : -.018);
    add(title, x, large ? 180 : 279, width, large ? 218 : 215, prayer ? 148 : 139, headMin, face, color, true);
    add(body, x, large ? 433 : prayer ? 504 : 480, width, large ? 251 : prayer ? 204 : 170,
      bodyMax, bodyMin, "body", prayer ? "#fffafa" : book ? ink : spot, true);
  } else if (theme === "table") {
    const x = url ? 800 : 960;
    if (url) qr = [1420, 435, 336];
    if (!large) add("At the Table", x, 234, 935, 133, 103, 72, mark, "#ffcb82", true);
    add(title, x, large ? 348 : 463, url ? 1020 : 1260, 302, 208, headMin, face, paper, true);
    add(body, x, large ? 703 : 754, url ? 980 : 1230, large ? 355 : 253, bodyMax, bodyMin, "body", "#fffcef", true);
  } else {
    const left = theme === "recruit" || theme === "course";
    const x = left ? 122 : theme === "mission" ? 839 : 860;
    const width = theme === "course" ? 992 : left ? 836 : 1790 - x;
    const mission = theme === "mission";
    if (url) qr = [left ? 1450 : 132, 624, 336];
    if (!large) {
      const name = { recruit: "JOIN US", course: "Discipleship", mission: "OUTREACH", giving: "Giving" }[theme];
      const size = { recruit: 123, course: 100, mission: 62, giving: 108 }[theme];
      add(name, x, 224, width, 152, size, 52, mark, mission ? "#ffda56" : spot, false, mission ? .09 : -.018);
    }
    add(title, x, large ? 307 : 469, width, large ? 415 : 305, theme === "recruit" ? 160 : 139,
      headMin, face, mission ? paper : ink, false, -.042);
    add(body, x, large ? 762 : 804, width, large ? 443 : 321, bodyMax, bodyMin,
      "body", mission ? "#ffffff" : ink, false);
  }
  return { boxes, qr };
}

export function suggest(title: string, category = ""): Theme {
  const edition = editionFor(title);
  if (edition) return edition;
  const s = (title + " " + category).normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  if (/새가족|새신자|newcomer/.test(s)) {
    if (/^새(?:가족|신자)등록(?:안내)?$/.test(title.replace(/\s/g, ""))) return "desk";
    if (/만찬/.test(s)) return "group";
    return /환영|소개|수료|welcome/.test(s) ? "flowers" : "desk";
  }
  if (/송별|전출|타주이주|마지막인사|인사드|팀장.*인사|감사인사|축복|farewell/.test(s)) return "letter";
  if (/예배환영|환영인사|welcometo|^환영|^welcome/.test(s)) return "sky";
  if (/순개편|순배정|순편성|순모임|친교|소그룹|smallgroup/.test(s)) return "group";
  if (/mt|수련회|수양회|캠프|아웃팅|retreat/.test(s)) return "trip";
  if (/기도회|예배|송구영신|성찬|부활절|worship|prayer/.test(s)) return "night";
  if (/생일|축하|결혼|birthday/.test(s)) return "flowers";
  if (/감사|간식|thanks/.test(s)) return "letter";
  return "notice";
}
