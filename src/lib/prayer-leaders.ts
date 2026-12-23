import { parseMemberAvatar, type MemberAvatar } from "./member-avatar";
import type { ProfileDirectoryRow } from "./member-profile-directory";
import type { PrayerEntry } from "./prayer-meetings";

export type PrayerLeader = { name: string; avatar: MemberAvatar | null };

// The public order stores plain text only. Never resolve a namesake by roster order.
export function prayerLeaderDirectory(rows: Pick<ProfileDirectoryRow, "name" | "profile_avatar">[]) {
  const byName = new Map<string, PrayerLeader>();
  for (const row of rows) {
    const name = row.name.normalize().trim();
    if (!name) continue;
    byName.set(name, { name, avatar: byName.has(name) ? null : parseMemberAvatar(row.profile_avatar) });
  }
  return [...byName.values()];
}

export function prayerLine(line: string) {
  const match = /^((시작|릴레이|통성|마무리|대표|오프닝) ?기도|기도)(?:(?:\s*[-:：]\s*|\s+)(.*))?$/u.exec(line.trim());
  const label = match?.[1] ?? "";
  const name = (match ? match[3] ?? "" : line).trim();
  const key = match?.[2] === "시작" || match?.[2] === "오프닝" ? "prayerOpening"
    : match?.[2] === "릴레이" ? "prayerRelay" : match?.[2] === "통성" ? "prayerTogether"
    : match?.[2] === "마무리" ? "prayerClosing" : undefined;
  return { label, name, key } as const;
}

export function findPrayerLeader(name: string, leaders: PrayerLeader[]) {
  const exact = name.normalize();
  const bare = exact.replace(/\s+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$/u, "");
  return leaders.find(person => person.name === exact) ??
    (bare !== exact ? leaders.find(person => person.name === bare) : undefined);
}

// Partial names are for suggestions only, never for resolving a saved assignment.
export function searchPrayerLeaders(query: string, leaders: PrayerLeader[]) {
  const term = query.normalize().trim().toLowerCase();
  if (!term) return leaders;
  const prefix: PrayerLeader[] = [];
  const other: PrayerLeader[] = [];
  for (const person of leaders) {
    const name = person.name.toLowerCase();
    if (name.startsWith(term)) prefix.push(person);
    else if (name.includes(term)) other.push(person);
  }
  return prefix.concat(other);
}

export function visiblePrayerLeaders(entries: PrayerEntry[], leaders: PrayerLeader[]) {
  const matches = new Set<PrayerLeader>();
  for (const entry of entries) {
    if (entry.title !== "기도") continue;
    for (const line of entry.detail.split("\n")) {
      const leader = findPrayerLeader(prayerLine(line).name, leaders);
      if (leader) matches.add(leader);
    }
  }
  return [...matches];
}

export function assignPrayerLeader(detail: string, index: number, name: string) {
  const lines = detail.split("\n");
  const { label } = prayerLine(lines[index] ?? "");
  lines[index] = label && name ? label + " - " + name : label || name;
  return lines.join("\n");
}
