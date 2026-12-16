import type { AuditLog } from "./types";

export const auditCategories = ["all", "members", "attendance", "permissions", "groups", "newcomers", "prayer", "bulletin", "sermons", "other"] as const;
export const auditPeriods = ["all", "today", "week", "month", "custom"] as const;
export const auditPageSize = 15;
export const auditNameScopes = ["all", "actor", "target"] as const;
export type AuditPage = { items: AuditLog[]; total: number; page: number };
export type AuditFilters = {
  scope: typeof auditNameScopes[number];
  name: string;
  category: typeof auditCategories[number];
  period: typeof auditPeriods[number];
  start: string;
  end: string;
};
export const defaultAuditFilters: AuditFilters = { scope: "all", name: "", category: "all", period: "all", start: "", end: "" };

function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

export function validAuditFilters(f: AuditFilters) {
  return !!f && typeof f.name === "string" && f.name.length <= 80 &&
    auditNameScopes.includes(f.scope) && auditCategories.includes(f.category) && auditPeriods.includes(f.period) &&
    (f.period !== "custom" || (typeof f.start === "string" && typeof f.end === "string" &&
      validDay(f.start) && validDay(f.end) && f.start <= f.end));
}

type Change = { field: string; before: unknown; after: unknown };
function objectValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Compare JSON objects by keys, not serialization order. Lists stay together as one field.
export function changedFields(before: unknown, after: unknown, path = ""): Change[] {
  if (before === after) return [];
  if ((objectValue(before) && (objectValue(after) || after == null)) ||
      (objectValue(after) && before == null)) {
    const left = objectValue(before) ? before : {};
    const right = objectValue(after) ? after : {};
    const fields = new Set([...Object.keys(left), ...Object.keys(right)]);
    return Array.from(fields).flatMap(key => changedFields(
      Object.hasOwn(left, key) ? left[key] : undefined,
      Object.hasOwn(right, key) ? right[key] : undefined,
      path ? path + "." + key : key,
    ));
  }
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  return [{ field: path, before, after }];
}
