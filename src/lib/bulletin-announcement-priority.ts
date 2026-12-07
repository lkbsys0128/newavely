import type { BulletinRow } from "./bulletin-content";

export function validAnnouncementDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function announcementStatus(row: BulletinRow, today: string) {
  if (row.announcementPriority === "important") return "important";
  if (row.announcementPriority !== "deadline" || !validAnnouncementDate(row.deadlineDate)) return "normal";
  if (validAnnouncementDate(today) && row.deadlineDate < today) return "expired";
  if (row.deadlineDate === today) return "today";
  return "deadline";
}

export function groupAnnouncements(rows: BulletinRow[], today: string) {
  const rank = (row: BulletinRow) => {
    const status = announcementStatus(row, today);
    return status === "today" || status === "deadline" ? 0 : status === "important" ? 1 : 2;
  };
  const sorted = rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index);
  const featured = sorted.filter(item => rank(item.row) < 2).slice(0, 2).map(item => item.row);
  return { featured, regular: sorted.filter(item => !featured.includes(item.row)).map(item => item.row) };
}

export function mergeAnnouncementPriorities(existing: BulletinRow[], incoming: BulletinRow[]) {
  const titleKey = (row: BulletinRow) => row.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return incoming.map(row => {
    const title = titleKey(row);
    if (!title) return { ...row };
    let matches = existing.filter(old => titleKey(old) === title);
    const incomingMatches = incoming.filter(next => titleKey(next) === title);
    // Sheet row numbers are positions, not identities. Ambiguous matches must not inherit another announcement's settings.
    if (matches.length !== 1 || incomingMatches.length !== 1) {
      matches = matches.filter(old => old.body === row.body && old.url === row.url);
      if (incomingMatches.filter(next => next.body === row.body && next.url === row.url).length !== 1) return { ...row };
    }
    if (matches.length !== 1) return { ...row };
    const old = matches[0];
    return { ...row, announcementPriority: old.announcementPriority, deadlineDate: old.deadlineDate, linkLabel: old.linkLabel, en: { ...old.en, ...row.en } };
  });
}
