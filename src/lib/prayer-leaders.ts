import { parseMemberAvatar, type MemberAvatar } from "./member-avatar";
import type { ProfileDirectoryRow } from "./member-profile-directory";
import type { PrayerEntry } from "./prayer-meetings";

export type PrayerLeader = { name: string; avatar: MemberAvatar | null; givenName?: string };

// The public order stores plain text only. Never resolve a namesake by roster order.
export function prayerLeaderDirectory(rows: Pick<ProfileDirectoryRow, "name" | "profile_avatar">[]) {
  const byName = new Map<string, PrayerLeader>();
  const givenCounts = new Map<string, number>();
  for (const row of rows) {
    const name = row.name.normalize().trim();
    if (!name) continue;
    if (/^[가-힣]{3}$/u.test(name)) {
      const given = name.slice(1);
      givenCounts.set(given, (givenCounts.get(given) ?? 0) + 1);
    }
    byName.set(name, { name, avatar: byName.has(name) ? null : parseMemberAvatar(row.profile_avatar) });
  }
  // Resolve legacy short names before filtering the directory down to this meeting.
  for (const person of byName.values()) {
    const given = person.name.slice(1);
    if (person.avatar && /^[가-힣]{3}$/u.test(person.name) && givenCounts.get(given) === 1 && !byName.has(given)) {
      person.givenName = given;
    }
  }
  return [...byName.values()];
}

// Generated orders use fixed strings in the DB validator. Format only for display.
export function displayPrayerLabel(label: string) {
  return label.replace(/^(\s*)(시작|통성)기도(?=\s|$)/u, "$1$2 기도");
}

export function prayerLine(line: string) {
  const match = /^((시작|릴레이|통성|마무리|대표|오프닝) ?기도|기도)(?:(?:\s*([-:：])\s*|\s+)(.*))?$/u.exec(line.trim());
  const label = match?.[1] ?? "";
  const name = (match ? match[4] ?? "" : line).trim();
  const key = match?.[2] === "시작" || match?.[2] === "오프닝" ? "prayerOpening"
    : match?.[2] === "릴레이" ? "prayerRelay" : match?.[2] === "통성" ? "prayerTogether"
    : match?.[2] === "마무리" ? "prayerClosing" : undefined;
  return { label, name, key, assigned: Boolean(match?.[3]) } as const;
}

export function findPrayerLeader(name: string, leaders: PrayerLeader[]) {
  const exact = name.normalize();
  const bare = exact.replace(/\s+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$/u, "");
  return leaders.find(person => person.name === exact) ??
    (bare !== exact ? leaders.find(person => person.name === bare) : undefined);
}

export function resolvePrayerLine(line: string, leaders: PrayerLeader[]) {
  const raw = prayerLine(line);
  const parsed = { ...raw, label: displayPrayerLabel(raw.label) };
  const exact = findPrayerLeader(parsed.name, leaders);
  // Only a labeled assignment can use a two-syllable given name, never free text.
  if (!exact && parsed.assigned && parsed.name) {
    const leader = leaders.find(person => person.givenName === parsed.name.normalize());
    if (leader) return { ...parsed, name: leader.name, leader };
  }
  return { ...parsed, leader: exact };
}

// Arbitrary partial names are for suggestions only.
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
      const { leader } = resolvePrayerLine(line, leaders);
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
