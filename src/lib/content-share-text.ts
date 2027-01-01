import type { MessageKey, Locale } from "./i18n";
import { bulletinReaderSections, formatBulletinTime, type BulletinContent } from "./bulletin-content";
import { translatedBulletinRow, translatedText } from "./bulletin-translation";
import type { CueSources, worshipCues } from "./worship-cue";
import type { AnnouncementRow } from "./announcements";

// Project explicit reader fields only. Never include note answers, assets, or source URLs.
export function bulletinShareText(title: string, date: string, content: BulletinContent, locale: Locale) {
  const sections = bulletinReaderSections(content).filter(s => s.title === "예배 순서" || s.title === "광고");
  return [translatedText(title, content.titleEn, locale), date + " · " + formatBulletinTime(content.time, locale),
    ...sections.map(s => [s.title === "광고" ? (locale === "ko" ? "광고" : "Announcements") : (locale === "ko" ? "예배 순서" : "Worship order"),
      ...s.rows.map((source,i) => { const row = translatedBulletinRow(source, locale); return [`${i+1}. ${row.title}`, row.body].filter(Boolean).join("\n"); })
    ].join("\n"))].filter(Boolean).join("\n\n");
}

export function approvedAnnouncementShareText(day: string, rows: AnnouncementRow[], t: (key: MessageKey)=>string, locale: Locale) {
  const headings = locale === "ko" ? { start: "예배 시작 광고", end: "예배 후 광고", other: "기타 광고" } : { start: "Opening announcements", end: "Closing announcements", other: "Other announcements" };
  return [`[${t("adsWorkspace")}] ${day}`, ...(["start","end","other"] as const).flatMap(phase => {
    const items = rows.filter(row=>row.phase===phase);
    return items.length ? [[headings[phase], ...items.map((row,i)=>`${i+1}. ${row.title}\n${row.body}`)].join("\n\n")] : [];
  })].join("\n\n");
}

export function cueShareText(data: CueSources, cues: ReturnType<typeof worshipCues>, t: (key: MessageKey)=>string, clock: (value?: string)=>string) {
  const blocks = cues.map(cue => {
    const note = cue.noteText ?? (cue.note && t(cue.note).replace("{timer}",clock(cue.lines?.[0])).replace("{stage}",clock(cue.lines?.[1])));
    const screen = cue.screenText ?? (cue.screen && t(cue.screen));
    const owner = cue.team ? t(cue.team) : cue.owner;
    return [`${clock(cue.start)} · ${cue.label ?? t(cue.title)}${cue.seconds > 0 ? ` (${cue.runtime})` : ""}`,
      owner && `${t("cuePerson")}: ${owner}`,
      ...(cue.title !== "cuePrepare" ? cue.lines ?? [] : []),
      cue.mic && `${t("cueMic")}: ${cue.mic}`, screen && `${t("cueScreen")}: ${screen}`, note,
      ...(data.canAds ? cue.notices?.map(notice=>notice.title) ?? [] : [])].filter(Boolean).join("\n");
  });
  return [`[${t("cueTitle")}] ${data.day} · ${t("cuePT")}${data.draft ? " · " + t("cueDraft") : ""}`, ...blocks].join("\n\n");
}

// Program title, song title or reading reference only; never prayer details or leader names.
export function prayerShareText(date: string, entries: readonly { title: string; detail: string }[], title: string) {
  return [`[${title}] ${date}`, ...entries.map((entry,i) => {
    const detail = entry.title === "찬양" || entry.title === "묵상/나눔" ? entry.detail.split("\n")[0]?.trim() : "";
    return `${i+1}. ${entry.title}${detail ? " · " + detail : ""}`;
  })].join("\n");
}
