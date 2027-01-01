import type { Member } from "./types";
import { worshipTeamIds, type WorshipTeam } from "./worship-workspaces";
import { normalizeMinistryList } from "./member-field-options";

export type TeamChanges = Partial<Record<WorshipTeam, boolean>>;
export type TeamSnapshot = Record<string, { teams: WorshipTeam[]; labels: string[] }>;

export function teamTarget({ id, name, authUserId, groupId, role, status }: Member) {
  return { id, name, authUserId, groupId, role, status };
}

const teamLabels: Record<WorshipTeam, string> = {
  music: "찬양팀", service: "예배운영팀", welcome: "웰컴팀", groups: "순팀", admin: "행정팀",
};

export function labelOnly({ teams, labels }: TeamSnapshot[string], team: WorshipTeam) {
  return !teams.includes(team) && normalizeMinistryList(labels).includes(teamLabels[team]);
}

export function teamReview(selected: Member[], snapshot: TeamSnapshot, changes: TeamChanges) {
  return selected.flatMap(member => {
    const { teams, labels } = snapshot[member.id];
    const before = worshipTeamIds.filter(team => teams.includes(team));
    const after = worshipTeamIds.filter(team => changes[team] ?? teams.includes(team));
    const removedLabels = worshipTeamIds.filter(team => changes[team] === false && labelOnly({ teams, labels }, team));
    if (before.join() === after.join() && !removedLabels.length) return [];
    return [{ member, before, after, removedLabels }];
  });
}
