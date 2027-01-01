import type { MessageKey } from "./i18n";
import { isSunday, type Step, type Week } from "./weekly-worship";

type Team = { title: MessageKey; description: MessageKey; tasks: readonly Step[] };

export const worshipTeams = {
  music: { title: "wwBand", description: "wwMusicTeamInfo", tasks: ["music"] },
  service: { title: "wwOps", description: "wwServiceTeamInfo", tasks: ["ads", "sermonSlides", "adSlides", "bulletin"] },
  welcome: { title: "wwWelcomeTeam", description: "wwWelcomeTeamInfo", tasks: [] },
  groups: { title: "wwGroupsTeam", description: "wwGroupsTeamInfo", tasks: [] },
  admin: { title: "wwAdminTeam", description: "wwAdminTeamInfo", tasks: [] },
} as const satisfies Record<string, Team>;

export type WorshipTeam = keyof typeof worshipTeams;
export const worshipTeamIds = Object.keys(worshipTeams) as WorshipTeam[];
const teamPath = "/worship/teams/";
const ministryPath = "/ministry/";
export const commonWorshipTasks = ["sermon", "script"] as const;
export type WorshipView = { team?: WorshipTeam; task?: Step };
export type WorshipPreviewParams = Record<string, string>;

function withQuery(path: string, params: URLSearchParams) {
  // Chrome 91 supports serialization but not URLSearchParams.size.
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function prayerHref(day: string, preview?: WorshipPreviewParams) {
  return worshipHref({}, day, preview) + "&prayer=1#prayer-leader";
}

export function cueHref(day?: string, preview?: WorshipPreviewParams) {
  const params = new URLSearchParams(preview);
  if (preview) params.set("cue","1");
  if (day && isSunday(day)) params.set("date", day);
  return withQuery(preview ? "/worship/preview" : "/worship/cue", params);
}

export function parseWorshipTeam(value?: string): WorshipTeam | undefined {
  return typeof value === "string" && Object.hasOwn(worshipTeams, value) ? value as WorshipTeam : undefined;
}

export function worshipTeamForPath(pathname: string): WorshipTeam | undefined {
  return pathname.startsWith(teamPath) ? parseWorshipTeam(pathname.slice(teamPath.length)) : undefined;
}

export function ministryTeamHref(team: WorshipTeam, day?: string) {
  const path = `${ministryPath}${team}`;
  return day && isSunday(day) ? `${path}?date=${day}` : path;
}

export function worshipTeamHomeHref(team: WorshipTeam, day?: string) {
  return tasksForWorshipView(team).length ? worshipHref({ team }, day) : ministryTeamHref(team, day);
}

export function worshipSermonHref(day: string) {
  return isSunday(day) ? `/sermons?date=${day}` : "/sermons";
}

export function tasksForWorshipView(team?: WorshipTeam): readonly Step[] {
  return team ? worshipTeams[team].tasks : commonWorshipTasks;
}

export function parseWorshipTask(value?: string, team?: WorshipTeam): Step | undefined {
  return tasksForWorshipView(team).find(task => task === value);
}

export function worshipTaskView(task: Step): WorshipView {
  return { team: worshipTeamIds.find(team => tasksForWorshipView(team).includes(task)), task };
}

export function canOpenWorshipTask(week: Week, step: Step) {
  if (!week.overviewTeams || week.dutySteps?.includes(step)) return true;
  const team = worshipTaskView(step).team;
  return !!team && week.overviewTeams.includes(team);
}

export function worshipHref(
  { team, task }: WorshipView = {},
  day?: string,
  preview?: WorshipPreviewParams,
) {
  const params = new URLSearchParams(preview);
  if (day && isSunday(day)) params.set("date", day);
  if (preview && team) params.set("team", team);
  if (task && parseWorshipTask(task, team)) params.set("task", task);
  const path = preview ? "/worship/preview" : team ? `${teamPath}${team}` : "/worship";
  return withQuery(path, params);
}
