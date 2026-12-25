import type { Visit } from "./member-space";

export const visitColumns = [
  { title: "주일 예배", label: "mxVisitWorship" },
  { title: "순모임", label: "mxVisitGroup" },
  { title: null, label: "mxVisitPrayer" },
] as const;

type VisitDay = { date: string; cells: Visit["status"][][]; other: Visit[] };

export function visitHistoryPage(records: Visit[]) {
  // The private history RPC returns at most 24 rows, newest first. A full
  // batch may end mid-day; start the next read at that day's first event.
  let size = records.length;
  if (size === 24) {
    const boundary = records.findIndex(v => v.date === records[size - 1].date);
    size = boundary || size - 1;
  }
  const months = new Map<string, VisitDay[]>();
  for (const record of records.slice(0, size)) {
    const month = record.date.slice(0, 7);
    const days = months.get(month) ?? [];
    if (!days.length) months.set(month, days);
    let day = days.at(-1);
    if (day?.date !== record.date) {
      day = { date: record.date, cells: visitColumns.map(() => []), other: [] };
      days.push(day);
    }
    const column = visitColumns.findIndex(item => item.title === record.title);
    if (column < 0) day.other.push(record);
    else day.cells[column].push(record.status);
  }
  return { months, size, more: size < records.length };
}
