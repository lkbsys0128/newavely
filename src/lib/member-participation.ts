export const participationKinds = ["regular", "occasional", "seasonal", "away"] as const;
export type ParticipationKind = typeof participationKinds[number];
export type ParticipationRevision = {
  revision: number;
  effectiveFrom: string;
  kind: ParticipationKind;
  seasonStart: string | null;
  seasonEnd: string | null;
};
type Participant = { participationHistory?: ParticipationRevision[]; participationNotExpectedDates?: string[] };

export function participationAt(member: Participant, date: string): ParticipationRevision | undefined {
  return member.participationHistory?.find(row => row.effectiveFrom <= date);
}

// Legacy members count as regular. Revisions are newest first and never retroactive.
export function expectsAttendance(member: Participant, date?: string): boolean {
  if (!date) return true;
  if (member.participationNotExpectedDates?.includes(date)) return false;
  const row = participationAt(member, date);
  if (!row || row.kind === "regular") return true;
  return row.kind === "seasonal" && !!row.seasonStart && !!row.seasonEnd &&
    date >= row.seasonStart && date <= row.seasonEnd;
}
// Delegated check-in needs historical event-day exceptions, not private revisions or future plans.
export function attendanceExpectationExceptions(member: Participant, eventDates: string[], today: string, selectedDate: string): string[] {
  return [...new Set(eventDates)].filter(date => (date <= today || date === selectedDate) && !expectsAttendance(member, date));
}
export function participationKindAt(member: Participant, date: string): ParticipationKind {
  return participationAt(member, date)?.kind ?? "regular";
}

export const participationLabels = {
  regular: "participationRegular", occasional: "participationOccasional",
  seasonal: "participationSeasonal", away: "participationAway",
} as const;
