import { z } from "zod";
import { safeBulletinUrl, type BulletinRow } from "./bulletin-content";
import type { AnnouncementImport } from "./bulletin-announcements";
import type { GoogleSheetCell } from "./google-sheets";
import { isSunday } from "./weekly-worship";

export const announcementPhases = ["start", "end", "other"] as const;
export const announcementRow = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(10000),
  category: z.string().trim().max(60),
  phase: z.enum(announcementPhases),
  url: z.string().trim().max(2000).refine(value => !value || safeBulletinUrl(value) === value),
}).strict();
// Audio belongs to this Sunday only, never to the reusable template or bulletin.
const weeklyRow = announcementRow.extend({
  piano: z.literal(true).optional(),
  playback: z.literal(true).optional(),
});
export const announcementRows = z.array(weeklyRow).max(50);
export type AnnouncementRow = z.infer<typeof weeklyRow>;
export type WeekAnnouncements = {
  day: string;
  revision: number;
  source: "sheet" | "app" | null;
  rows: AnnouncementRow[];
  approved: boolean;
  approvedAt: string | null;
  editor: boolean;
  approver: boolean;
};
export type AnnouncementTemplate = { id: string; revision: number; row_data: AnnouncementRow; archive_row: number | null };
export type ArchivedAnnouncement = { row: number; draft: AnnouncementRow; originalLink: string; dates: string[] };

export function announcementWorkspaceHref(day?: string) {
  return day && isSunday(day) ? `/worship/announcements?date=${day}` : "/worship/announcements";
}

// Keep existing slots for reordering a phase. For a new or moved item, offer
// insertion points in the remaining list, including the end of its new phase.
export function announcementPositions(rows: readonly AnnouncementRow[], index: number, phase: AnnouncementRow["phase"]) {
  const samePhase = rows[index]?.phase === phase;
  const target = samePhase ? rows : rows.filter((_, i) => i !== index);
  const positions = target.flatMap((item, i) => item.phase === phase ? [i] : []);
  if (samePhase) return positions;
  if (positions.length) return [...positions, positions[positions.length - 1] + 1];
  const nextPhase = target.findIndex(item => announcementPhases.indexOf(item.phase) > announcementPhases.indexOf(phase));
  return [nextPhase < 0 ? target.length : nextPhase];
}

export function placeAnnouncement(rows: readonly AnnouncementRow[], index: number, row: AnnouncementRow, position: number) {
  if (rows[index]?.phase !== row.phase) {
    const next = rows.filter((_, i) => i !== index);
    next.splice(position, 0, row);
    return next;
  }
  // A sheet can interleave phases. Leave every other phase in its original slots.
  const slots = announcementPositions(rows, index, row.phase);
  const items = slots.filter(i => i !== index).map(i => rows[i]);
  items.splice(slots.indexOf(position), 0, row);
  const next = [...rows];
  slots.forEach((slot, i) => { next[slot] = items[i]; });
  return next;
}

export function rowsFromAnnouncementSheet(data: AnnouncementImport): AnnouncementRow[] {
  return data.sections.flatMap(({ name, rows }) => {
    const label = name.normalize("NFKC").replace(/\s/g, "").replace(/^에배/, "예배");
    const phase = /^(예배시작|예배전)광고/.test(label) ? "start" : label.startsWith("예배후광고") ? "end" : "other";
    return rows.map(({ title, body, url }) => ({ title, body, url, phase, category: "" }));
  });
}

export function announcementImport(rows: readonly AnnouncementRow[]): AnnouncementImport {
  const names = { start: "예배 시작광고", end: "예배 후 광고", other: "기타 광고" };
  const sections = new Map<AnnouncementRow["phase"], BulletinRow[]>();
  rows.forEach(({ title, body, url, phase }, index) => {
    const section = sections.get(phase) ?? [];
    section.push({ id: `announcement-${index + 1}`, title, body, url, person: "", image: "", standing: false });
    sections.set(phase, section);
  });
  return { sections: [...sections].map(([phase, rows]) => ({ name: names[phase], rows })), warnings: [] };
}

export function reviewAnnouncementArchive(cells: GoogleSheetCell[][]) {
  const headings = cells[0]?.map(cell => cell.text.normalize("NFKC").replace(/\s/g, "")) ?? [];
  const [title, body, category, link, start, end] = ["제목", "세부내용", "종류", "링크", "시작", "종료"].map(name => headings.indexOf(name));
  if ([title, body, category, link, start, end].some(index => index < 0)) throw new Error("archive-layout");

  let omitted = 0;
  const candidates = cells.slice(1).flatMap((row, index) => {
    if (!row.some(cell => cell.text.trim())) return [];
    const parsed = announcementRow.safeParse({
      title: row[title]?.text ?? "", body: row[body]?.text ?? "", url: "", phase: "other",
      category: (row[category]?.text ?? "").replace(/^\s*\d+[.)]\s*/, ""),
    });
    if (!parsed.success) { omitted++; return []; }
    const originals = [...new Set([...(row[link]?.links ?? []), row[link]?.text ?? ""].filter(Boolean))];
    return [{
      row: index + 2, draft: parsed.data, originalLink: originals.join(" · "),
      dates: [row[start]?.text ?? "", row[end]?.text ?? ""],
    }];
  });
  return { candidates, omitted };
}

export function prayerRequestMailto(address: string | undefined, locale: "ko" | "en") {
  const to = address?.trim();
  if (!to || !/^[a-z0-9][a-z0-9._+-]*@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(to)) return null;
  const subject = locale === "ko" ? "[형제교회 뉴웨이브] 중보기도 요청" : "[Community Church of Seattle · Newave] Prayer Request";
  const divider = "━━━━━━━━━━━━━━━━━━━━";
  const lines = locale === "ko" ? [
    "목사님, 안녕하세요.",
    "",
    "아래의 기도제목을 두고 함께 기도해 주시기를 부탁드립니다.",
    "",
    divider,
    "",
    "01. 기도제목",
    "",
    "[기도를 요청하고 싶은 내용을 자유롭게 작성해 주세요.]",
    "",
    "02. 요청자 정보 (선택)",
    "",
    "• 이름",
    "• 소속 순",
    "",
    "03. 회신 요청 (선택)",
    "",
    "• 희망 연락 방법 (이메일 / 문자 / 전화)",
    "• 연락처",
    "• 연락 가능한 시간대",
    "",
    divider,
    "",
    "함께 마음을 모아 기도해 주셔서 감사합니다.",
  ] : [
    "Dear Pastor,",
    "",
    "Please join me in praying for the following.",
    "",
    divider,
    "",
    "01. Prayer request",
    "",
    "[Share what you would like prayer for.]",
    "",
    "02. About me (optional)",
    "",
    "• Name",
    "• Small group",
    "",
    "03. Reply preferences (optional)",
    "",
    "• Preferred contact method (email / text / phone)",
    "• Contact information",
    "• Best time to reach me",
    "",
    divider,
    "",
    "Thank you for praying with me.",
  ];
  const body = lines.join("\r\n") + "\r\n";
  return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
