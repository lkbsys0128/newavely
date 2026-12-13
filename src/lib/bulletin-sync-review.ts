import { matchAnnouncement, mergeAnnouncement } from "./bulletin-announcement-priority";
import type { BulletinRow } from "./bulletin-content";
import { deduplicateCalendarRows } from "./bulletin-calendar";

export type AnnouncementDraft = { rows: BulletinRow[]; dates: BulletinRow[] };
export type AnnouncementChange = {
  before?: BulletinRow;
  after: BulletinRow;
  previousDates: BulletinRow[];
  nextDates: BulletinRow[];
  datesChanged: boolean;
};

function linkedDates(dates: BulletinRow[], id: string) {
  return dates.filter(event => event.schedule ? event.schedule.sourceId === id : event.id === "calendar-" + id);
}

function reserve(used: Set<string>, id: string) {
  let candidate = id;
  for (let suffix = 2; used.has(candidate); suffix++) candidate = id.slice(0, 90) + "-" + suffix;
  used.add(candidate);
  return candidate;
}

export function syncTranslation(row: BulletinRow, field: "title" | "body") {
  const translation = row.en?.[field];
  return translation?.source === row[field] ? translation.value : "";
}

function signature(row: BulletinRow) {
  return [row.title, row.body, row.url, syncTranslation(row, "title"), syncTranslation(row, "body"),
    row.schedule?.date, row.schedule?.time, row.schedule?.allDay];
}

export function reviewAnnouncements(draft: AnnouncementDraft, incoming: AnnouncementDraft) {
  const used = new Set(draft.rows.map(row => row.id));
  // An orphaned calendar link must not be claimed by a new item at the same sheet position.
  for (const event of draft.dates) {
    if (event.schedule) used.add(event.schedule.sourceId);
    else if (event.id.startsWith("calendar-")) used.add(event.id.slice("calendar-".length));
  }
  const changes: AnnouncementChange[] = [];
  const unchanged: BulletinRow[] = [];
  const matched = new Set<string>();
  for (const row of incoming.rows) {
    const before = matchAnnouncement(draft.rows, incoming.rows, row);
    const after = before ? mergeAnnouncement(before, row) : { ...row, id: reserve(used, row.id) };
    const previousDates = before ? linkedDates(draft.dates, before.id) : [];
    const nextDates = deduplicateCalendarRows(linkedDates(incoming.dates, row.id)).map(event => ({
      ...event,
      id: event.schedule ? event.id : "calendar-" + after.id,
      ...(event.schedule && { schedule: { ...event.schedule, sourceId: after.id } }),
    }));
    const datesChanged = JSON.stringify(previousDates.map(signature)) !== JSON.stringify(nextDates.map(signature));
    if (before) {
      matched.add(before.id);
      if (!datesChanged && JSON.stringify(signature(before)) === JSON.stringify(signature(after))) {
        unchanged.push(before);
        continue;
      }
    }
    changes.push({ before, after, previousDates, nextDates, datesChanged });
  }
  return { changes, unchanged, kept: draft.rows.filter(row => !matched.has(row.id)) };
}

// Replace in place, append additions in sheet order and leave all other rows untouched.
export function applyAnnouncementChanges(draft: AnnouncementDraft, selected: AnnouncementChange[]) {
  const replacements = new Map(selected.map(change => [change.after.id, change.after]));
  const rows = draft.rows.map(row => replacements.get(row.id) ?? row);
  rows.push(...selected.filter(change => !change.before).map(change => change.after));
  const changedDates = selected.filter(change => change.datesChanged);
  const replacedDates = new Set(changedDates.flatMap(change => change.previousDates));
  const dates = draft.dates.filter(event => !replacedDates.has(event));
  const used = new Set(dates.map(event => event.id));
  for (const change of changedDates) {
    for (const event of change.nextDates) dates.push({ ...event, id: reserve(used, event.id) });
  }
  if (rows.length > 50 || dates.length > 50) return null;
  return { rows, dates };
}
