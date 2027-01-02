import type { MessageKey } from "./i18n";
import { worshipCueFocus, type CueViews, type worshipCues } from "./worship-cue";
import type { Duty } from "./worship-duties";

export const teamPositions = {
  sound: "pointSound", slides: "pointProjection", camera: "pointCamera",
} as const;
type Position = keyof typeof teamPositions;
type Assignment = "host" | "music" | "slides" | "ads" | "sermonSlides";
export type CueRoster = { roles: Assignment[]; lead: boolean; preferenceKey?: string };
export type PointMode = "all" | "focus" | "only";
type Focus = NonNullable<ReturnType<typeof worshipCueFocus>>;
type Cues = ReturnType<typeof worshipCues>;
export type PointRole = Position | "opening" | "closing" | "music" | "ads" | "service";
export type DisplayFocus = Focus & { pointRoles?: PointRole[] };

// Preparation of sermon materials or a bulletin does not identify the speaker or the MC.
export function weeklyCueRoles(day: string, duties: Duty[], playing: boolean) {
  const roles = new Set<Assignment>();
  for (const duty of duties) {
    if (duty.day !== day) continue;
    if (duty.task === "script") roles.add("host");
    if (duty.task === "music") roles.add("music");
    if (duty.task === "adSlides") roles.add("slides");
    if (duty.task === "ads" || duty.task === "sermonSlides") roles.add(duty.task);
  }
  if (playing) roles.add("music");
  return [...roles];
}

export function pointRoles(focus: DisplayFocus | null): PointRole[] {
  if (!focus) return [];
  if (focus.pointRoles) return focus.pointRoles;
  if (focus.value === "role:service") return ["service"];
  // Musicians may also have an ad row marked primary for a piano accompaniment.
  if (focus.value === "role:music") return ["music"];
  const roles: PointRole[] = [];
  if (focus.primary.has("cueWelcome") || focus.primary.has("cueAnnouncements")) roles.push("opening");
  if (focus.primary.has("cueClosing")) roles.push("closing");
  if (focus.primary.has("cuePraise")) roles.push("music");
  return roles;
}

// These are viewing lenses only. Never pass them to the saved role/assignee editor.
const positions = {
  sound: [["cuePrepare","cueVideo","cueWelcome","cuePraise","cuePrayer","cueReading","cueSermon","cueResponse","cueSending","cueClosing"],["cueBlessing"],["cueMissingSongs"]],
  camera: [["cueVideo","cueWelcome","cuePraise","cuePrayer","cueReading","cueSermon","cueResponse","cueSending","cueClosing"],["cuePrepare","cueBlessing"],[]],
  slides: [["cueVideo","cueAnnouncements","cueClosing"],["cuePrepare","cueSending"],["cueMissingAds","cueMissingAdSlides"]],
  ads: [["cueAnnouncements","cueClosing"],["cueVideo","cueSending"],["cueMissingAds"]],
  sermonSlides: [["cueReading","cueSermon"],["cuePrayer"],["cueMissingSermonSlides","cueMissingReading"]],
} satisfies Record<Position | "ads" | "sermonSlides", [MessageKey[],MessageKey[],MessageKey[]]>;

function positionFocus(key: keyof typeof positions): DisplayFocus {
  const [primary,preparation,gaps] = positions[key];
  return { value:"crew:"+key, viewKey:"", primary:new Set<string>(primary), preparation:new Set<string>(preparation),
    gaps:new Set<MessageKey>(gaps), guides:[], guideText:undefined, pointRoles:key === "sermonSlides" ? [] : [key] };
}

export function displayCueFocus(cues: Cues, names: string[], roles: Assignment[], views?: CueViews, selected = "mine"): DisplayFocus | null {
  const view = (value: string) => worshipCueFocus(cues, value, names, views);
  if (selected !== "mine") {
    const position = (Object.keys(teamPositions) as Position[]).find(key => selected === "crew:"+key);
    return position ? positionFocus(position) : view(selected);
  }
  const personal = view("mine");
  const parts: DisplayFocus[] = personal ? [personal] : [];
  for (const role of roles) {
    const part = role === "host" || role === "music" ? view("role:"+role) : positionFocus(role);
    if (part) parts.push(part);
  }
  if (!parts.length) return null;
  const primary = new Set(parts.flatMap(part => [...part.primary]));
  const customGuides = new Set(parts.flatMap(part => part.guideText ? part.guides : []));
  return { value:"mine", viewKey:personal?.viewKey ?? "", primary,
    preparation:new Set(parts.flatMap(part => [...part.preparation]).filter(key => !primary.has(key))),
    guides:[...new Set(parts.flatMap(part => part.guides).filter(guide => !customGuides.has(guide)))],
    guideText:[...new Set(parts.map(part => part.guideText).filter(Boolean))].join("\n") || undefined,
    gaps:new Set(parts.flatMap(part => [...part.gaps])),
    pointRoles:[...new Set(parts.flatMap(pointRoles))] };
}

export function pointMode(hasFocus: boolean, lead: boolean, preference?: string | null): PointMode {
  if (!hasFocus) return "all";
  if (preference === "only" || preference === "focus" || preference === "all") return preference;
  return lead ? "all" : "focus";
}
