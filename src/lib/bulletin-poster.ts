import { suggest } from "../app/worship/announcements/slide-series";
import type { BulletinRow } from "./bulletin-content";
import { translatedBulletinRow } from "./bulletin-translation";

// No lookups by Sunday or slide number. Only the visible web bulletin row can
// supply text, including in the dialog and the per-item share action.
export function bulletinCard(source: BulletinRow, locale: "ko" | "en") {
  const translated = translatedBulletinRow(source, locale);
  const ko = locale === "ko";
  const farewell = /(?:팀장님?\s*(?:마지막\s*)?인사|작별\s*인사|송별\s*인사|farewell message)(?:드립니다)?[.!]?$/i.test(source.title.trim());
  const welcome = /(?:(?:새가족|새신자)\s*(?:환영|소개)|welcome,?\s*newcomers?)(?:합니다)?[.!]?$/i.test(source.title.trim());
  const row = farewell || welcome ? {
    ...translated, en: undefined, person: "", image: "", url: "", linkLabel: "",
    title: farewell ? (ko ? "감사 인사" : "A note of thanks") : (ko ? "새가족 환영" : "Welcome, newcomers"),
    body: farewell ? (ko ? "함께 섬겨 주신 분께 감사의 마음을 전합니다." : "Thank you for serving our community.")
      : (ko ? "뉴웨이브에 오신 새가족 여러분을 환영합니다." : "We're glad you've joined Newave."),
  } : translated;
  const { title, body } = row;
  const copy = body.replace(/\s+/g, " ").trim();
  const lead = body.trim().split(/\r?\n|(?<=[.!?。])\s+/)[0].replace(/^[-•]\s*/, "");
  const plain = { title, body: lead, caption: lead };
  const result = (art: typeof plain) => ({
    row, art, subject: farewell ? "감사 인사" : welcome ? "새가족 환영" : source.title, caption: art.caption,
  });
  if (farewell) return result({ title: ko ? "감사합니다" : "Thank you", body, caption: body });
  if (locale === "en" && body !== source.body && /Worship Service/i.test(title)) {
    const service = copy.match(/^[^.]+ will be held in the ([a-z ]+) on ([A-Z][a-z]+ \d{1,2}) at (\d{1,2}:\d{2} [AP]M(?: and \d{1,2}:\d{2} [AP]M)?)\./);
    if (service) return result({ title, body: service[2] + "\n" + service[3] + " · " + service[1],
      caption: [service[2], service[3], service[1]].join(" · ") });
  }
  if (welcome || body !== source.body || /취소|연기|변경|중단|미정|제외|없습|마감|대신|[~–—]|부터|까지/.test(copy)) return result(plain);

  // Recognize only complete schedule phrases; keep all other prose in the reader.
  if (/예배|기도회/.test(title)) {
    const match = copy.match(/^(\d{1,2}월\s*\d{1,2}일)\s*(본당|소예배실|예배실)에서 [^.]+[.]\s*시간은 ((?:오전|오후|저녁|새벽)\s*\d+시(?:\s*\d+분)?(?:[와과]\s*\d+시(?:\s*\d+분)?)?)입니다[.]/);
    if (match) return result({ title, body: match[1] + "\n" + match[3] + "   ·   " + match[2],
      caption: [match[1], match[3], match[2]].join(" · ") });
  }
  if (/\bMT\b|수련회|캠프/i.test(title)) {
    const match = copy.match(/^(\d{1,2}월\s*\d{1,2}일)\s*((?:오전|오후|저녁|새벽)\s*\d+시(?:\s*(?:반|\d+분))?)\s*(?:형제교회\s*)?(빌딩\s*\d+)에서/);
    if (match) {
      const time = match[2].replace(/시\s*반$/, "시 30분");
      const place = match[3].replace(/빌딩\s*/, "빌딩 ");
      const when = match[1] + " " + time;
      return result({ title, body: [when, place, row.url && row.linkLabel?.trim()].filter(Boolean).join("\n"), caption: when + " · " + place });
    }
  }
  if (/새가족\s*등록/.test(title)) {
    const visit = copy.match(/예배\s*후\s*(뒤쪽|앞쪽|로비|입구)\s*웰컴팀/);
    if (visit) {
      const direction = "예배 후 " + visit[1] + " 웰컴팀으로 와 주세요.";
      const meeting = /처음 오셨거나 등록하신 새가족/.test(copy) &&
        /처음 오신 분들은 목사님과 새가족 만남을 가져 주시기 바랍니다[.]/.test(copy);
      return result({
        title: title.trim() === "새가족 등록" ? "새가족 등록 안내" : title,
        body: meeting ? [direction, "처음 오셨거나 새가족으로 등록하셨다면", "처음 오신 분은 목사님과 인사를 나눠요."].join("\n") : direction,
        caption: visit[0],
      });
    }
  }
  if (/순\s*(배정|편성)/.test(title)) {
    const next = copy.match(/^((?:다음|이번)\s*주일)(?:\s*(\d{1,2}\/\d{1,2})일?)?에\s*새로운 순\s*(?:배정|편성)이 발표될 예정입니다[.]/);
    if (next) {
      const when = next[2] ? next[1] + " (" + next[2] + ")" : next[1];
      const closing = /오늘은 마지막 순원들과 함께 즐거운 순모임/.test(copy)
        ? "\n오늘은 지금의 순원들과 마지막 모임을 함께해요." : "";
      return result({ title: title.replace(/순(배정|편성)/, "순 $1"), body: when + "에 발표합니다." + closing, caption: when + " 발표" });
    }
  }
  return result(plain);
}

// Alternate a landscape print with a pair of different sizes. A lone print
// always fills the available space without changing the priority order.
export function bulletinPrint(index: number, count: number, subject: string) {
  const layout = index % 3 === 0 || (index % 3 === 1 && index === count - 1)
    ? "wide" : index % 6 === 1 || index % 6 === 5 ? "snapshot" : "portrait";
  const theme = suggest(subject);
  const asset = theme === "notice" ? ["sky", "print/letter", "letter", "print/sky"][index % 4]
    : (theme === "table" || theme === "group") && layout !== "wide" ? "group"
    : ["letter", "sky", "desk"].includes(theme) ? theme : "print/" + theme;
  const focus = asset === "group" || asset === "desk" ? "0%"
    : ["mission", "giving"].includes(theme) ? "20%"
    : ["course", "recruit", "night"].includes(theme) ? "85%" : "50%";
  return { layout, asset, focus };
}
