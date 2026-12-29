import type { Role } from "./rbac";

export type Person = { id: string; name: string; groupId: string | null; role: Role; status: "new" | "active" | "care" };
type Group = { id: string; name: string; leaderId: string | null; leaderName: string | null; capacity: number };
export type History = { groups: (Group & { rate: number | null })[]; members: Omit<Person, "status">[] };
export type Duty = "staff" | "assistant" | "member" | "hold";
export type Assignment = { id: string; group: string; duty: Duty };
export type Draft = { names: string[]; rows: Assignment[] };
type GroupRole = "staff" | "assistant" | "member";
export type Recovery = {
  archive: string; excluded: number; unassigned: number; blocked: "draft" | "changed" | null;
  changes: { name: string; from: GroupRole; to: GroupRole }[];
};
export type YearState = {
  restore?: Recovery | null;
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
  return { names, rows: [...rows.values()] };
}

export function assignMembers(draft: Draft, group: string, ids: string[]): Draft {
  if (!draft.names.includes(group)) return draft;
  const selected = new Set(ids);
  return { ...draft, rows: draft.rows.map(row => selected.has(row.id) && !row.group && row.duty === "member"
    ? { ...row, group } : row) };
}
