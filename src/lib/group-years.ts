import type { Role } from "./rbac";

export type Person = { id: string; name: string; groupId: string | null; role: Role; status: "new" | "active" | "care" };
type Group = { id: string; name: string; leaderId: string | null; leaderName: string | null; capacity: number };
export type History = { groups: (Group & { rate: number | null })[]; members: Omit<Person, "status">[] };
export type Duty = "staff" | "assistant" | "member" | "hold";
export type Assignment = { id: string; group: string; duty: Duty };
export type Draft = { names: string[]; rows: Assignment[]; liveIds?: (string | null)[] };
type GroupRole = "staff" | "assistant" | "member";
export type Recovery = {
  archive: string; excluded: number; unassigned: number; blocked: "draft" | "changed" | null;
  changes: { name: string; from: GroupRole; to: GroupRole }[];
};
export type YearState = {
  restore?: Recovery | null;
  draftOnly?: boolean;
  members: Person[]; groups: Group[]; excluded: number; year: number; revision: string; basis: string;
  draft: Assignment[] | null; names: string[] | null; savedAt: string | null; stale: boolean; owner: boolean;
  archives: { id: string; year: number; date: string; final: boolean; beforeRestore?: boolean; reversed?: boolean }[];
};

const normalize = (value: string) => value.replace(/\s/g, "").toLowerCase();
export function validName(names: string[], name: string) {
  const key = normalize(name);
  return name.length <= 60 && !/[\p{Cc}]/u.test(name) && !key.includes("공동체리더") &&
    !["", "보류", "미배정", "#hold"].includes(key) && !names.some(other => normalize(other) === key);
}

export function canLead(person: Person, duty: Duty) {
  if (duty === "member" || duty === "hold") return true;
  if (person.status === "new") return false;
  // Group leadership is recorded separately. Deputy duties require the assistant account role.
  return duty === "staff" || !["owner", "admin", "leader", "welcome"].includes(person.role);
}

export function prepareDraft(data: YearState, source: "saved" | "current" | "empty" = "saved"): Draft {
  const saved = new Map(data.draft?.map(row => [row.id, row]));
  const names = source === "saved" ? data.names ?? [] : [];
  const copied = new Map<string, string>();
  if (source === "current") {
    for (const group of data.groups) {
      const original = group.name.trim();
      const name = validName(names, original) ? original : "Group " + group.id;
      copied.set(group.id, name);
      names.push(name);
    }
  }
  const rows = data.members.map((person): Assignment => {
    const row = saved.get(person.id);
    if (source === "saved" && row) return row;
    const group = source === "current" && data.groups.find(g => g.id === person.groupId);
    if (!group) return { id: person.id, group: "", duty: "member" };
    const duty = group.leaderId === person.id ? "staff" : person.role === "assistant" ? "assistant" : "member";
    return { id: person.id, group: copied.get(group.id)!, duty };
  });
  return { names, rows };
}

export function move(draft: Draft, id: string, group: string, duty: Duty): Draft {
  return { ...draft, rows: draft.rows.map(row => row.id === id ? { id, group, duty } : row) };
}

export function openLivePlan(data: YearState): Draft {
  const draft = prepareDraft(data, "current");
  return { names: draft.names, liveIds: data.groups.map(g => g.id),
    rows: draft.rows.map(row => row.group ? row : { ...row, duty: "hold" }) };
}

export function defaultToLive(data: YearState) {
  return data.groups.length > 0 && !data.draft &&
    data.archives.some(a => a.year === data.year - 1 && a.final && !a.reversed && !a.beforeRestore);
}

export function liveGroups(draft: Draft) {
  return draft.names.map((name, index) => ({ name, id: draft.liveIds?.[index] ?? null }));
}

export function liveChanges(data: YearState, draft: Draft) {
  const before = new Map(data.groups.map(g => [g.id,g]));
  const after = new Map(liveGroups(draft).map(g => [g.name,g.id]));
  const members = new Map(data.members.map(m => [m.id,m]));
  const groups = liveGroups(draft).filter(g => !g.id || g.name !== before.get(g.id)?.name);
  const moves = draft.rows.filter(row => {
    const member = members.get(row.id)!;
    if (!row.group) return !!member.groupId;
    const id = after.get(row.group);
    return !id || id !== member.groupId || (before.get(id)?.leaderId === row.id) !== (row.duty === "staff");
  });
  return { groups, moves };
}

export function review(data: YearState, draft: Draft) {
  const people = new Map(data.members.map(person => [person.id, person]));
  const leaders = draft.names.filter(name => draft.rows.filter(a => a.group === name && a.duty === "staff").length !== 1);
  const missing = draft.rows.filter(a => !a.group && a.duty !== "hold").length;
  const held = draft.rows.filter(a => a.duty === "hold").length;
  const invalid = draft.rows.filter(a => {
    const person = people.get(a.id);
    return !person || !canLead(person, a.duty) || (a.group && (!draft.names.includes(a.group) || a.duty === "hold"));
  });
  const changes = draft.rows.filter(a => {
    const person = people.get(a.id);
    return person && ["staff", "assistant", "member"].includes(person.role) &&
      person.role !== (a.duty === "hold" ? "member" : a.duty);
  });
  const ownerOnly = !data.owner && draft.rows.some(a => {
    const person = people.get(a.id);
    if (draft.liveIds && person?.role === "owner") {
      const target = draft.liveIds[draft.names.indexOf(a.group)] ?? null;
      const leading = data.groups.some(g => g.id === person.groupId && g.leaderId === a.id);
      return (a.group ? !target || target !== person.groupId : !!person.groupId) || leading !== (a.duty === "staff");
    }
    return person?.role === "owner" && (person.groupId || a.duty !== "hold");
  });
  return { leaders, missing, held, invalid, ownerOnly, changes,
    ready: draft.names.length > 0 && !leaders.length && !missing && !invalid.length && !ownerOnly &&
      new Set(draft.rows.map(a => a.id)).size === data.members.length && draft.rows.length === data.members.length };
}

/** Draft names are stored as data. Keep them identical across interface languages. */
export function addLeaderGroups(draft: Draft, members: Person[], ids: string[]): Draft {
  const people = new Map(members.map(m => [m.id, m]));
  const names = [...draft.names];
  const rows = new Map(draft.rows.map(row => [row.id, row]));
  for (const id of new Set(ids)) {
    const person = people.get(id);
    const row = rows.get(id);
    if (!person || !row || row.duty === "staff" || !canLead(person, "staff") || names.length >= 100) continue;
    const base = person.name.trim().replace(/\s+/g, " ").slice(0, 48).trim();
    const stem = base && validName([], base + " 순") ? base + " 순" : "새 순";
    let group = stem;
    for (let n = 2; !validName(names, group); n++) group = stem + " " + n;
    names.push(group);
    rows.set(id, { id, group, duty: "staff" });
  }
  return { ...draft, names, rows: [...rows.values()] };
}

export function assignMembers(draft: Draft, group: string, ids: string[]): Draft {
  if (!draft.names.includes(group)) return draft;
  const selected = new Set(ids);
  return { ...draft, rows: draft.rows.map(row => selected.has(row.id) && !row.group && (row.duty === "member" || draft.liveIds)
    ? { ...row, group, duty: "member" } : row) };
}

export type YearAttendanceRange = { start: string; end: string };
export type YearAttendance = { range: YearAttendanceRange; weeks: number; present: Record<string, number> };
export type YearAttendanceSort = "default" | "high" | "low";
type YearAttendanceRecord = { memberId: string; date: string; title: string; status: string };

export function yearAttendanceRange(weeks: number, end: string): YearAttendanceRange {
  const start = new Date(end + "T12:00:00Z");
  start.setUTCDate(start.getUTCDate() - weeks * 7 + 1);
  return { start: start.toISOString().slice(0, 10), end };
}

export function validYearAttendanceRange(range: YearAttendanceRange, today: string) {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  return valid(range.start) && valid(range.end) && range.start <= range.end && range.end <= today &&
    Date.parse(range.end) - Date.parse(range.start) <= 365 * 86400000;
}

// Current planning roster, not historical group membership. Count a recorded Sunday once.
export function buildYearAttendance(ids: string[], records: YearAttendanceRecord[], range: YearAttendanceRange): YearAttendance {
  const members = new Map(ids.map(id => [id, new Set<string>()]));
  const dates = new Set<string>();
  for (const record of records) {
    const present = members.get(record.memberId);
    if (!present || record.date < range.start || record.date > range.end ||
        new Date(record.date + "T12:00:00Z").getUTCDay() !== 0 ||
        (record.title !== "주일 예배" && record.title !== "순모임")) continue;
    dates.add(record.date);
    if (record.status === "present") present.add(record.date);
  }
  return { range, weeks: dates.size, present: Object.fromEntries([...members].map(([id, days]) => [id, days.size])) };
}

export function yearAttendanceRate(attendance: YearAttendance | null, id: string): number | null {
  if (!attendance?.weeks || !Object.hasOwn(attendance.present, id)) return null;
  return Math.round(attendance.present[id] * 100 / attendance.weeks);
}

// A global person comparison ignores groups and leadership duties entirely.
export function compareIndividualYearAttendance(a: string, b: string, attendance: YearAttendance | null, sort: YearAttendanceSort) {
  if (sort === "default" || !attendance?.weeks) return 0;
  const x = Object.hasOwn(attendance.present, a) ? attendance.present[a] : undefined;
  const y = Object.hasOwn(attendance.present, b) ? attendance.present[b] : undefined;
  if (x === undefined || y === undefined) return x === undefined ? (y === undefined ? 0 : 1) : -1;
  return sort === "high" ? y - x : x - y;
}

export function compareYearAttendance(a: Assignment, b: Assignment, attendance: YearAttendance | null, sort: YearAttendanceSort) {
  const rank = { staff: 0, assistant: 1, member: 2, hold: 2 };
  return rank[a.duty] - rank[b.duty] || compareIndividualYearAttendance(a.id, b.id, attendance, sort);
}

// Calculate against the working draft, not the old group memberships or rounded percentages.
// Leaders and deputies count equally; unassigned and held members do not belong to any group.
export function yearGroupAttendanceAverages(draft: Draft, attendance: YearAttendance | null) {
  const groups = new Map(draft.names.map(name => [name, new Set<string>()]));
  for (const row of draft.rows) {
    if (row.duty !== "hold") groups.get(row.group)?.add(row.id);
  }
  return [...groups].map(([name, ids]) => {
    const known = attendance?.weeks ? [...ids].filter(id => Object.hasOwn(attendance.present, id)) : [];
    const rate = attendance && attendance.weeks > 0 && ids.size > 0 && known.length === ids.size
      ? Math.round(known.reduce((sum, id) => sum + attendance.present[id], 0) * 100 / (attendance.weeks * ids.size)) : null;
    return { name, count: ids.size, known: known.length, rate };
  });
}
