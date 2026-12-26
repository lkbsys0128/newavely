import type { BulletinRow } from "./bulletin-content";

export function validAnnouncementDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

type AnnouncementPriority = Pick<BulletinRow, "announcementPriority" | "deadlineDate">;

export function announcementStatus(row: AnnouncementPriority, today: string) {
  if (row.announcementPriority === "important") return "important";
  if (row.announcementPriority !== "deadline" || !validAnnouncementDate(row.deadlineDate)) return "normal";
  if (validAnnouncementDate(today) && row.deadlineDate < today) return "expired";
  if (row.deadlineDate === today) return "today";
  return "deadline";
}

export function groupAnnouncements<T extends AnnouncementPriority>(rows: T[], today: string) {
  const rank = (row: T) => {
    const status = announcementStatus(row, today);
    return status === "today" || status === "deadline" ? 0 : status === "important" ? 1 : 2;
  };
  const sorted = rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index);
  const featured = sorted.filter(item => rank(item.row) < 2).slice(0, 2).map(item => item.row);
  return { featured, regular: sorted.filter(item => !featured.includes(item.row)).map(item => item.row) };
}

const titleKey = (row: BulletinRow) => row.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

// A sheet row number is a position, not an identity. Repeated titles need an exact match.
export function matchAnnouncement(existing: BulletinRow[], incoming: BulletinRow[], row: BulletinRow) {
  const title = titleKey(row);
  if (!title) return;
  const sameTitle = (other: BulletinRow) => titleKey(other) === title;
  const matches = existing.filter(sameTitle);
  const candidates = incoming.filter(sameTitle);
  if (matches.length === 1 && candidates.length === 1) return matches[0];
  const exact = (other: BulletinRow) => other.body === row.body && other.url === row.url;
  const unique = matches.filter(exact);
  if (unique.length === 1 && candidates.filter(exact).length === 1) return unique[0];
}

export function mergeAnnouncement(old: BulletinRow, row: BulletinRow): BulletinRow {
  return {
    ...old, title: row.title, body: row.body, url: row.url,
    ...(row.en && { en: { ...old.en, ...row.en } }),
  };
}

export function mergeAnnouncementPriorities(existing: BulletinRow[], incoming: BulletinRow[]) {
  return incoming.map(row => {
    const old = matchAnnouncement(existing, incoming, row);
    return old ? { ...mergeAnnouncement(old, row), id: row.id } : { ...row };
  });
}
