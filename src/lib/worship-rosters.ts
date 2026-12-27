import type { Host } from "./worship-mc";
import type { Notice } from "./worship-materials";

// Keep the order, spelling and duplicate names of the confirmed list.
export function normalizeRoster(value:string) {
  return value.split(/[,，·ㆍ•、\t\r\n]+/).map(name=>name.trim()).filter(Boolean).join(", ");
}

export const rosterKeys = ["birthdays", "guests", "graduates", "readers"] as const;
export type RosterKey = typeof rosterKeys[number];
export type RosterCandidate = { key: RosterKey; name: string };

function category(value: string): RosterKey | undefined {
  const label = value.normalize().replace(/\s/g, "").replace(/^(?:이달의|이번달|지난달|\d{1,2}월)/, "");
  if (/^생일(?:자|축하|자축하)?$/.test(label)) return "birthdays";
  if (/^(?:등록새가족|새가족(?:환영|등록|등록자)?)$/.test(label)) return "guests";
  if (/^새가족(?:과정)?수료자?$/.test(label)) return "graduates";
  if (/^(?:성경)?통독(?:완료자|완독자|자)$/.test(label)) return "readers";
}

export function rosterLine(title: string, line: string) {
  if (!/생일|새\s*가족|통독/.test(title)) return;
  const match = /^\s*(?:[-•·]\s*)?([^:：]{1,25})[:：]\s*(.+)$/.exec(line);
  if (!match) return;
  const rowCategory = category(title);
  const key = /^(?:명단|이름|대상자)$/.test(match[1].trim()) ? rowCategory : category(match[1]);
  if (key && (!rowCategory || rowCategory === key)) return { key, raw: match[2] };
}

// Only parse labelled lists in closing announcements. Never infer names
// from free text, the church directory or attendance records.
export function rosterSuggestions(rows: readonly Notice[]): RosterCandidate[] {
  const result: RosterCandidate[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.phase !== "end") continue;
    for (const line of row.body.split(/\r?\n/)) {
      const entry = rosterLine(row.title, line);
      if (!entry) continue;
      const {key,raw} = entry;
      const names = normalizeRoster(raw).split(",").map(s => s.trim().replace(/\s*(?:형제|자매)?님$|\s+(?:형제|자매)$/, ""));
      if (!names.length || names.some(n => !/^[가-힣]{2,5}$/.test(n) || /^(?:미정|없음|확인필요|준비중|추후공지|해당없음|확인중|별도안내)$/.test(n))) continue;
      for (const name of names) {
        const id = key + "/" + name;
        if (seen.has(id)) continue;
        seen.add(id);
        result.push({ key, name });
        if (result.length >= 100) return result;
      }
    }
  }
  return result;
}

export function appendRoster(host: Host, selected: readonly RosterCandidate[]) {
  const patch: Partial<Record<RosterKey, string>> = {};
  for (const {key, name} of selected) {
    const current = patch[key] ?? host[key];
    const existing = normalizeRoster(current).split(",").map(n => n.trim().replace(/\s*(?:형제|자매)?님$|\s+(?:형제|자매)$/, ""));
    if (!existing.includes(name)) patch[key] = [current.trim(), name].filter(Boolean).join(", ");
  }
  return patch;
}
