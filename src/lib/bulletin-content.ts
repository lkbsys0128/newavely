import { newUuid } from "./browser-compat";
import { validPlan, type PosterPlan } from "./poster-plan";
import { parseBibleLink } from "./bible-links";
import { formatClockTime } from "./clock-time";
import { validAnnouncementDate } from "./bulletin-announcement-priority";
import { validReflectionNotes, type ReflectionNote } from "./bulletin-reflection";
import { validBulletinEnglish, validTranslatedText, translatedBulletinRow, type BulletinEnglish, type TranslatedText, type BulletinLinkEnglish } from "./bulletin-translation";

export const bulletinSections = ["예배 순서", "광고", "말씀노트", "캘린더", "섬기는 사람들"] as const;
export type BulletinRow = { poster?: PosterPlan; id: string; title: string; body: string; person: string; url: string; image: string; standing: boolean; announcementPriority?: "normal" | "important" | "deadline"; deadlineDate?: string; linkLabel?: string; reflectionNotes?: ReflectionNote[]; en?: BulletinEnglish; schedule?: { date: string; time: string; allDay: boolean; sourceId: string } };
export type BulletinContent = { time: string; titleEn?: TranslatedText; linksEn?: BulletinLinkEnglish[]; sermonSource?: { id: string; version: number; date: string; title: string }; englishSermon?: { title: string; text: string }; sections: { title: string; visible: boolean; rows: BulletinRow[] }[] };
export function bulletinEnglishSermonUrl(content: BulletinContent) {
  for (const section of content.sections) {
    if (!section.visible) continue;
    for (const row of section.rows) {
      if (row.title.trim().toLowerCase() !== "english sermon") continue;
      const url = safeBulletinUrl(row.url);
      if (url) return url;
    }
  }
  return "";
}
export function bulletinReaderSections(content: BulletinContent) {
  const englishSermonUrl = bulletinEnglishSermonUrl(content);
  return content.sections.filter(section => section.visible).map(section => ({
    ...section,
    rows: section.title === "예배 순서"
      ? section.rows.filter(row => !isNextPrayerRow(row)).map(withCongregationLabel)
      : section.title === "섬기는 사람들"
      ? section.rows.filter(row => !isNextPrayerRow(row))
      : section.title === "말씀노트" && englishSermonUrl
      ? section.rows.filter(row => !(row.title.trim().toLowerCase() === "english sermon" && safeBulletinUrl(row.url) === englishSermonUrl))
      : section.rows,
  })).filter(section => section.rows.length > 0);
}
export function isPrayerRow(row: Pick<BulletinRow, "title">) {
  return /^(대표)?기도$/.test(row.title.replace(/\s/g, ""));
}
export function isScriptureRow(row: BulletinRow) {
  return row.title.replace(/\s/g, "") === "성경봉독";
}
export function isWorshipPraiseRow(row: BulletinRow) {
  return /^(경배와찬양|찬양과경배|찬양)$/.test(row.title.replace(/\s/g, ""));
}
export function isResponseSongRow(row: BulletinRow) {
  return row.title.replace(/\s/g, "") === "결단찬양";
}
export function responseSongRow(content: BulletinContent) {
  const matches = content.sections[0].rows.filter(isResponseSongRow);
  // Only offer the shortcut when the target is unambiguous.
  return matches.length === 1 ? matches[0] : undefined;
}
export function isNextPrayerRow(row: BulletinRow) {
  return row.title.replace(/\s/g, "") === "다음주기도";
}
export function prayerSlot(section: number, row: BulletinRow) {
  if (section === 0 && isPrayerRow(row)) return "current";
  if ((section === 0 || section === 4) && isNextPrayerRow(row)) return "next";
  return null;
}

export function bulletinNextPrayerPerson(content: BulletinContent, locale: "ko" | "en" = "ko") {
  for (const title of ["예배 순서", "섬기는 사람들"]) {
    const section = content.sections.find(section => section.title === title && section.visible);
    const row = section?.rows.find(isNextPrayerRow);
    if (row) { const translated = translatedBulletinRow(row, locale); return translated.person.trim() || translated.body.trim(); }
  }
  return "";
}
export function formatBulletinTime(time: string, locale: "ko" | "en" = "ko") {
  const label = formatClockTime(time, locale);
  if (label === time) return time;
  return label + (locale === "ko" ? " 예배" : " Worship");
}
export function newBulletinRow(title = "", id: string = newUuid()): BulletinRow {
  return { id, title, body: "", person: "", url: "", image: "", standing: false };
}
export const congregationLabel = "다 함께";
export function withCongregationLabel(row: BulletinRow): BulletinRow {
  if (!["다같이", "다 같이", congregationLabel].includes(row.person.trim())) return row;
  return { ...row, person: congregationLabel, en: { ...row.en, person: { source: congregationLabel, value: "All Together" } } };
}
export function englishWorshipPerson(person: string) {
  const titles: Record<string, string> = { "목사": "Pastor", "장로": "Elder", "집사": "Deacon" };
  const match = /^([가-힣]+) (목사|장로|집사)$/.exec(person);
  return match ? `${titles[match[2]]} ${match[1]}` : undefined;
}
export function withWorshipLabels(row: BulletinRow): BulletinRow {
  const labels: Record<string, string> = {
    "환영 및 광고": "Welcome & Announcements", "경배와찬양": "Praise & Worship", "기도": "Prayer",
    "성경봉독": "Scripture Reading", "말씀": "Message", "결단찬양": "Song of Response", "축도": "Benediction",
    "파송 찬양": "Sending Song", "예배 후 광고": "Closing Announcements",
    "경배와 찬양": "Praise & Worship", "성경 봉독": "Scripture Reading", "결단 찬양": "Song of Response",
    "다음 주 기도": "Next Week’s Prayer", "담당 교역자": "Pastor", "부장": "Ministry Directors", "팀장": "Team Leader",
  };
  const people: Record<string, string> = { "인도자": "Worship Leader", "뉴웨이브 찬양팀": "Newave Worship Team" };
  const person = people[row.person] ?? englishWorshipPerson(row.person);
  return withCongregationLabel({ ...row, en: { ...row.en,
    ...(labels[row.title] ? { title: { source: row.title, value: labels[row.title] } } : {}),
    ...(person ? { person: { source: row.person, value: person } } : {}),
  } });
}

// Snapshot of the six assigned small-group leaders for the 2027 edition.
// No member lookup on the public reader. A saved roster remains editable.
const leaderTitle = "청년 리더 · 순장";
const leaders2027 = "김도현, 김우영, 김한솔\n이준혁, 이진혁, 최영민";
const isLeaderRow = (row: BulletinRow) => row.title.replace(/[\s·]/g, "") === "청년리더순장";
const isOldRoster = (person: string) =>
  person.replace(/[\s/]/g, "") === "임주환,이진혁,이준혁,김도현형제안은지,강주은자매";

export function bulletinStaffForDate(rows: BulletinRow[], date: string, creating = false) {
  if (!date.startsWith("2027-")) {
    // Changing the date of a new issue must not carry the 2027 default into another year.
    return creating && date ? rows.filter(row => !(isLeaderRow(row) && row.person === leaders2027 && !row.body && !row.image && !row.url)) : rows;
  }
  const teamIndex = rows.findIndex(row => row.title.trim() === "팀장");
  const leaders = rows.find(isLeaderRow);
  const updated = rows.filter(row => row.title.trim() !== "팀장");
  // Existing drafts are seeded only when the previous default is still present.
  if (!leaders && (creating || teamIndex >= 0) && updated.length < 50) {
    const row = newBulletinRow(leaderTitle, rows[teamIndex]?.id);
    row.person = leaders2027;
    row.en = { title: { source: leaderTitle, value: "Young Adult Leaders · Small Groups" } };
    updated.splice(teamIndex >= 0 ? teamIndex : updated.length, 0, row);
  } else if (leaders && isOldRoster(leaders.person)) {
    // The translation helper ignores old text, but also remove it from the editor.
    const en = { ...leaders.en };
    delete en.person;
    en.title ??= { source: leaders.title, value: "Young Adult Leaders · Small Groups" };
    updated[updated.indexOf(leaders)] = { ...leaders, person: leaders2027, en };
  }
  return updated;
}

export function emptyBulletinContent(date = ""): BulletinContent {
  const people: Record<string, string> = {
    "인도": "이사야 목사", "말씀": "이사야 목사", "축도": "이사야 목사", "교회소식": "이사야 목사",
    "결단 찬양": congregationLabel, "파송 찬양": congregationLabel, "경배와 찬양": "뉴웨이브 찬양팀", "성경 봉독": "인도자",
    "담당 교역자": "이사야 목사", "부장": "박덕우 장로, 이봉준 장로",
  };
  const content = { time: "14:00", sections: bulletinSections.map((title, i) => ({ title, visible: true, rows:
    (i === 0 ? ["환영 및 광고", "경배와 찬양", "기도", "성경 봉독", "말씀", "결단 찬양", "축도", "파송 찬양", "예배 후 광고"] : i === 4 ? ["담당 교역자", "부장"] : []).map(name => withWorshipLabels({ ...newBulletinRow(name), person: people[name] ?? "", standing: ["경배와 찬양", "결단 찬양", "축도"].includes(name) })) })) };
  content.sections[4].rows = bulletinStaffForDate(content.sections[4].rows, date, true);
  return content;
}
export function safeBulletinUrl(value: string, image = false) {
  if (!value) return "";
  if (image && /^\/api\/bulletin-image\?path=[0-9a-f-]{36}\.(jpg|png)$/.test(value)) return value;
  if (!image && parseBibleLink(value)) return value;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? value : ""; } catch { return ""; }
}
export function validBulletinContent(value: unknown): value is BulletinContent {
  if (!value || typeof value !== "object") return false;
  const content = value as BulletinContent;
  return typeof content.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(content.time)
    && (content.sermonSource === undefined || Boolean(content.sermonSource && typeof content.sermonSource.id === "string" && /^[0-9a-f-]{36}$/i.test(content.sermonSource.id) && Number.isInteger(content.sermonSource.version) && content.sermonSource.version > 0 && validAnnouncementDate(content.sermonSource.date) && typeof content.sermonSource.title === "string" && content.sermonSource.title.length <= 120))
    && (content.englishSermon === undefined || Boolean(content.englishSermon && typeof content.englishSermon.title === "string" && content.englishSermon.title.length <= 200 && typeof content.englishSermon.text === "string" && content.englishSermon.text.length <= 100000))
    && (content.titleEn === undefined || validTranslatedText(content.titleEn, 120))
    && (content.linksEn === undefined || (Array.isArray(content.linksEn) && content.linksEn.length <= 50 && new Set(content.linksEn.map(link => link?.url)).size === content.linksEn.length && content.linksEn.every(link => link && typeof link.url === "string" && link.url.length <= 2000 && safeBulletinUrl(link.url) === link.url && (link.title === undefined || validTranslatedText(link.title, 120)) && (link.description === undefined || validTranslatedText(link.description, 2000)))))
    && Array.isArray(content.sections) && content.sections.length === 5 && content.sections.every((section, i) =>
      section.title === bulletinSections[i] && typeof section.visible === "boolean" && Array.isArray(section.rows) && section.rows.length <= 50
      && new Set(section.rows.map(row => row?.id)).size === section.rows.length
      && section.rows.every(row => row && ["id", "title", "body", "person", "url", "image"].every(key => typeof row[key as keyof BulletinRow] === "string")
        && row.id.length > 0 && row.id.length <= 100 && row.title.length <= 120 && row.body.length <= 10000 && row.person.length <= 120
        && row.url.length <= 2000 && row.image.length <= 2000 && typeof row.standing === "boolean"
        && (row.announcementPriority === undefined || ["normal", "important", "deadline"].includes(row.announcementPriority))
        && (row.deadlineDate === undefined || row.deadlineDate === "" || validAnnouncementDate(row.deadlineDate))
        && (row.announcementPriority !== "deadline" || validAnnouncementDate(row.deadlineDate))
        && (row.linkLabel === undefined || (typeof row.linkLabel === "string" && row.linkLabel.length <= 80))
        && (row.reflectionNotes === undefined || validReflectionNotes(row.reflectionNotes))
        && (row.poster === undefined || validPlan(row.poster))
        && (row.en === undefined || validBulletinEnglish(row.en))
        && (row.schedule === undefined || Boolean(row.schedule && validAnnouncementDate(row.schedule.date) && typeof row.schedule.time === "string" && (!row.schedule.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(row.schedule.time)) && typeof row.schedule.allDay === "boolean" && !(row.schedule.allDay && row.schedule.time) && typeof row.schedule.sourceId === "string" && row.schedule.sourceId.length <= 100))
        && (!row.url || safeBulletinUrl(row.url) === row.url) && (!row.image || safeBulletinUrl(row.image, true) === row.image)));
}
