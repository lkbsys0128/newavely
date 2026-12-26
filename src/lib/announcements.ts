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
export const announcementRows = z.array(announcementRow).max(50);
export type AnnouncementRow = z.infer<typeof announcementRow>;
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

export function prayerRequestLinks(address: string | undefined, locale: "ko" | "en") {
  const to = address?.trim();
  if (!to || !/^[a-z0-9][a-z0-9._+-]*@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(to)) return null;
  const subject = locale === "ko" ? "[뉴웨이블리] 중보기도 요청" : "[Newavely] Prayer request";
  const body = locale === "ko" ? "이름 (선택)\r\n\r\n기도제목\r\n\r\n답장을 원하시면 편한 연락 방법과 시간을 알려주세요.\r\n"
    : "Name (optional)\r\n\r\nPrayer request\r\n\r\nIf you would like a reply, share your preferred way and time to be contacted.\r\n";
  const gmail = new URL("https://mail.google.com/mail/");
  gmail.search = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body }).toString();
  const mailto = `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { gmail: gmail.href, mailto };
}
