import { z } from "zod";
import type { AnnouncementRow } from "./announcements";

export const graduationMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const graduationMonthData = z.object({
  month: graduationMonth, revision: z.number().int().nonnegative(),
  ids: z.array(z.uuid()).max(100), elsewhere: z.record(z.uuid(), graduationMonth),
});
export type GraduationMonthData = z.infer<typeof graduationMonthData>;
export const graduationNames = z.object({
  month: graduationMonth,
  names: z.array(z.string().trim().min(1).max(120)).max(100),
});

export function currentGraduationMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  return parts.find(p => p.type === "year")?.value + "-" + parts.find(p => p.type === "month")?.value;
}

export function isGraduationTitle(title: string) {
  return /새가족(?:과정)?수료(?:자|식|축하)?/.test(title.normalize("NFKC").replace(/\s/g, ""));
}

// The import is a draft edit only. Preserve other existing copy and logistics.
export function withGraduationNames(row: AnnouncementRow, names: readonly string[]): AnnouncementRow {
  const line = "새가족 수료자: " + names.join(", ");
  const lines = row.body.split(/\r?\n/);
  const roster = /^\s*(?:[-•·]\s*)?(?:새\s*가족\s*(?:과정\s*)?수료자?|수료자|명단|이름|대상자)\s*[:：]/;
  const isRosterLine = (value: string) => roster.test(value) ||
    /^\s*[(（](?:[가-힣]{2,5}\s*[,，·ㆍ•、]\s*)*[가-힣]{2,5}[)）]\s*$/.test(value);
  const first = lines.findIndex(isRosterLine);
  const body = first < 0 ? [row.body.trim(), line].filter(Boolean).join("\n")
    : lines.flatMap((value, index) => isRosterLine(value) ? index === first ? [line] : [] : [value]).join("\n");
  return {
    ...row, title: row.title.trim() || "새가족 수료",
    phase: row.title.trim() ? row.phase : "end",
    body,
  };
}
