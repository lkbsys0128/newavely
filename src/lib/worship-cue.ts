import type { MessageKey } from "./i18n";
import type { AnnouncementRow } from "./announcements";
import type { Notice } from "./worship-materials";
import { firstSunday } from "./worship-materials";
import { worshipSongTitle } from "./worship-music";

export type CueRowEdit = { seconds?: number; mic?: string; screen?: string; note?: string };
export const cueItemIds = [
  "cuePrepare", "cueVideo", "cueWelcome", "cueAnnouncements", "cuePraise", "cuePrayer",
  "cueReading", "cueSermon", "cueResponse", "cueBlessing", "cueSending", "cueEnd", "cueAfter",
] as const;
export type CueItemId = typeof cueItemIds[number];
export const cueLayoutLimit = 32;
export const cueCustomId = /^custom-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export type CueLayoutItem = CueItemId | (CueRowEdit & { id: string; title: string; assignee?: string });
export const cueMarks = ["primary", "preparation", "none"] as const;
export type CueView = { marks?: Record<string, typeof cueMarks[number]>; guide?: string };
export type CueViews = Record<string, CueView>;
export type CueEdits = {
  views?: CueViews;
  time?: string;
  rows?: Record<string, CueRowEdit>;
  guides?: Record<string, string>;
  layout?: CueLayoutItem[];
  removed?: Partial<Record<CueItemId, number>>;
};
export type CueSettings = { version: number; editable: boolean; edits: CueEdits };

// Keep a slot for each excluded standard cue. Only visible items affect timing.
export function cueEditorOrder(edits: CueEdits) {
  const visible = (edits.layout ?? cueItemIds).map(item => typeof item === "string" ? item : item.id);
  const hidden = cueItemIds.filter(id => !visible.includes(id));
  const slots = [...visible];
  const removed = edits.removed ?? {};
  for (const id of hidden.filter(id => removed[id] !== undefined).sort((a,b) => removed[a]! - removed[b]!)) {
    slots.splice(removed[id]!, 0, id);
  }
  // Older sheets only stored visible rows. Fill gaps using the nearest standard
  // neighbour without changing the order of any existing rows.
  for (const id of hidden) {
    if (slots.includes(id)) continue;
    const index = cueItemIds.indexOf(id);
    const next = cueItemIds.slice(index + 1).find(key => slots.includes(key));
    const prev = cueItemIds.slice(0, index).reverse().find(key => slots.includes(key));
    slots.splice(next ? slots.indexOf(next) : prev ? slots.indexOf(prev) + 1 : slots.length, 0, id);
  }
  return { slots, hidden: new Set<string>(hidden) };
}

export type CueSources = {
  day: string; current: string; early: boolean; team?: "music" | "service";
  shared?: boolean; hasClosing?: boolean;
  draft?: boolean; publishedOnly?: boolean; time?: string; order?: { title: string; body?: string; person?: string }[];
  rosterPrayer?: string; prayer?: string; host?: string; sermon?: { title: string; passage: string; preacher: string };
  songs?: string[]; canAds: boolean; ads?: Array<Notice & Partial<Pick<AnnouncementRow, "url" | "piano" | "playback">>>; script?: boolean;
  pianoSlots?: { phase: Notice["phase"]; number: number }[];
  slides?: { sermonSlides: boolean; adSlides: boolean }; sheetFailed?: boolean; cueSettings?: CueSettings;
};

export function announcementCues(source: CueSources, phase: Notice["phase"]) {
  if (!source.canAds) {
    return (source.pianoSlots ?? []).filter(slot => slot.phase === phase)
      .map(slot => ({ number: slot.number, piano: true, playback: false, title: "" }));
  }
  return (source.ads ?? []).filter(ad => ad.phase === phase).flatMap((ad, i) =>
    ad.piano || ad.playback ? [{ number: i + 1, piano: !!ad.piano, playback: !!ad.playback, title: ad.title }] : []);
}

type Cue = {
  audio?: ReturnType<typeof announcementCues>;
  assignedRole?: keyof typeof worshipCueRoles;
  title: MessageKey; seconds: number; label?: string; owner?: string; team?: MessageKey; mic?: string; screen?: MessageKey;
  lines?: string[]; note?: MessageKey; screenText?: string; noteText?: string; waiting?: MessageKey; personPending?: MessageKey; notices?: CueSources["ads"];
};

function clock(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(11,19);
}

// Service wall time (Seattle), not the browser's local date or DST offset.
export function worshipCues(source: CueSources) {
  const row = (pattern: RegExp) => {
    const matches = source.order?.filter(r => pattern.test(r.title.replace(/\s/g,"")));
    return matches?.length === 1 ? matches[0] : undefined;
  };
  const edits = source.cueSettings?.edits;
  const serviceTime = edits?.time ?? source.time;
  const time = serviceTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(serviceTime) ? serviceTime : "14:00";
  const [hour, minute] = time.split(":").map(Number);
  const serviceStart = hour * 3600 + minute * 60;
  const host = row(/^(환영및광고|예배시작광고|사회)$/)?.person || source.host;
  // An empty active seat means unassigned, even if the bulletin still has a name.
  const prayer = (source.rosterPrayer ?? (row(/^(대표)?기도$/)?.person || source.prayer)) || undefined;
  const scripture = row(/^성경봉독$/);
  const sermon = row(/^(설교|말씀)$/);
  const speaker = source.sermon?.preacher || sermon?.person;
  const passage = source.sermon?.passage || scripture?.body;
  const title = source.sermon?.title || sermon?.body;
  const leader = row(/^인도$/)?.person;
  const reader = scripture?.person && scripture.person !== "인도자" ? scripture.person : leader || speaker;
  // An empty native plan means an unconfirmed revision. Never resurrect its previous song list.
  const songs = source.songs?.map(s=>s.trim()).filter(Boolean);
  const praise = songs?.filter(s=>worshipSongTitle(s)===s)
    ?? row(/^(찬양|경배와찬양|찬양과경배)$/)?.body?.split("\n").filter(Boolean) ?? [];
  const response = songs?.filter(s=>worshipSongTitle(s)!==s).map(worshipSongTitle).filter(Boolean) ?? [];
  const responseName = row(/^결단찬양$/)?.body;
  if (!response.length && responseName && songs?.length !== 0) response.push(responseName);
  const send = row(/^파송찬양$/);
  const opening = source.ads?.filter(a=>a.phase==="start");
  const closing = source.ads?.filter(a=>a.phase==="end");
  const openingAudio = announcementCues(source, "start");
  const closingAudio = announcementCues(source, "end");
  const hasClosing = firstSunday(source.day) || !!closing?.length || !!closingAudio.length || source.hasClosing === true;
  const adWait = !source.canAds ? "cueRestricted" : source.sheetFailed ? "cueSheetFailed" : "cueWaitAds";
  const sermonWait = source.publishedOnly ? "cueWaitPublished" : "cueWaitSermon";
  const cues: Cue[] = [
    {title:"cuePrepare", seconds:600, team:"wwOps", screen:"cueLoop", note:"cuePrepNote"},
    {title:"cueVideo", seconds:30, team:"wwOps", screen:"cueSound"},
    {title:"cueWelcome", seconds:30, owner:host, personPending:"cueWaitHost", mic:"W-19", screen:"cueWelcomeScreen", note:"cueWelcomeNote"},
    {title:"cueAnnouncements", seconds:180, owner:host, team:host ? undefined : "wwMC", mic:"W-19", screen:"wwAdSlides",
      note:"cueAdsNote", audio:openingAudio, notices:opening, waiting:opening?.length ? undefined : adWait},
    {title:"cuePraise", seconds:1320, team:"wwBand", mic:"W-20 / W-21~23", screen:"cueLyrics", lines:praise,
      note:"cuePrayerStandby", waiting:praise.length ? undefined : "cueWaitSongs"},
    {title:"cuePrayer", seconds:180, owner:prayer, personPending:"cueWaitPrayer", mic:"W-18"},
    {title:"cueReading", seconds:300, owner:reader, personPending:sermonWait, mic:"W-18", screen:"cueScripture",
      lines:passage ? [passage] : [], waiting:passage ? undefined : sermonWait},
    {title:"cueSermon", seconds:2100, owner:speaker, personPending:sermonWait, mic:"W-18", screen:"wwSermonSlides",
      lines:[title,passage].filter((s):s is string=>!!s), waiting:title && passage ? undefined : sermonWait, note:"cueSermonNote"},
    {title:"cueResponse", seconds:480, team:"wwBand", mic:"W-18 / W-20 / W-21", screen:"cueLyrics",
      lines:response, waiting:response.length ? undefined : "cueWaitResponse"},
    {title:"cueBlessing", seconds:60, owner:row(/^축도$/)?.person || speaker, personPending:sermonWait, mic:"W-18", note:"cueSendNote"},
    {title:"cueSending", seconds:120, team:"cueTogether", mic:"W-20 / W-21", screen:"cueLyrics", lines:send?.body ? [send.body] : []},
    {title:"cueEnd", seconds:0},
    hasClosing ? {title:"cueClosing", seconds:0, owner:row(/^예배후광고$/)?.person || host, personPending:"cueWaitHost",
      audio:closingAudio, notices:closing, waiting:closing?.length ? undefined : source.ads ? "cueNoClosing" : adWait}
      : {title:"cueCommunity", seconds:0},
  ];
  const defaults = new Map(cueItemIds.map((id, index) => [id, cues[index]]));
  const layout = edits?.layout ?? cueItemIds;
  let cursor = serviceStart - (layout[0] === "cuePrepare" ? (edits?.rows?.cuePrepare?.seconds ?? 600) : 0);
  return layout.map(item=>{
    const id = typeof item === "string" ? item : item.id;
    const cue: Cue = typeof item === "string" ? defaults.get(item)! : customCue(item);
    const edit = typeof item === "string" ? edits?.rows?.[cue.title] : item;
    const seconds = edit?.seconds ?? cue.seconds;
    const start = clock(cursor);
    cursor += seconds;
    const lines = cue.title === "cuePrepare"
      ? [clock(cursor-Math.min(seconds,300)).slice(0,5),clock(cursor-Math.min(seconds,60)).slice(0,5)]
      : cue.lines;
    return { ...cue, id, start, end: clock(cursor), seconds, lines, mic:edit?.mic ?? cue.mic, screenText:edit?.screen, noteText:edit?.note,
      runtime:seconds === 3600 ? "60:00" : clock(seconds).slice(3) };
  });
}

// Pick only gaps that affect this running order, with the same visibility as its sources.
export function worshipCueGaps(source: CueSources, cues: ReturnType<typeof worshipCues>): MessageKey[] {
  const gaps: MessageKey[] = [];
  const find = (title: MessageKey) => cues.find(cue => cue.title === title);
  const sermon = find("cueSermon");
  const reading = find("cueReading");
  const opening = find("cueAnnouncements");
  const welcome = find("cueWelcome");
  const prayer = find("cuePrayer");
  const ads = source.canAds && Boolean(opening?.notices?.length);
  const canSeeSharedDetails = !source.team && !source.publishedOnly;
  if (canSeeSharedDetails && welcome && !welcome.owner) gaps.push("cueMissingHost");
  if (source.team !== "music" && source.canAds && opening && !ads) gaps.push("cueMissingAds");
  if ((source.team || !source.publishedOnly || source.order) && find("cuePraise")?.waiting) gaps.push("cueMissingSongs");
  if (canSeeSharedDetails && prayer && !prayer.owner) gaps.push("cueMissingPrayer");
  const sermonReady = Boolean(sermon?.owner && !sermon.waiting);
  const readingReady = Boolean(reading?.owner && !reading.waiting);
  if (canSeeSharedDetails && ((sermon && !sermonReady) || (reading && !readingReady))) gaps.push("cueMissingReading");
  if (sermonReady && (!reading || readingReady) && source.slides?.sermonSlides === false) gaps.push("cueMissingSermonSlides");
  if (ads && source.slides?.adSlides === false) gaps.push("cueMissingAdSlides");
  if (canSeeSharedDetails && ads && sermonReady && readingReady && source.script === false) gaps.push("cueMissingScript");
  return gaps;
}

export const worshipCueRoles = {
  host: {
    label: "wwMC", guide: "cueGuideHost",
    primary: ["cueWelcome", "cueAnnouncements", "cueClosing"], preparation: ["cuePrepare", "cueVideo"],
    gaps: ["cueMissingHost", "cueMissingAds", "cueMissingScript", "cueMissingAdSlides"],
  },
  music: {
    label: "wwBand", guide: "cueGuideMusic",
    primary: ["cuePraise", "cueResponse", "cueSending"], preparation: ["cuePrepare", "cueSermon", "cueBlessing"],
    gaps: ["cueMissingSongs"],
  },
  prayer: {
    label: "cuePrayer", guide: "cueGuidePrayer",
    primary: ["cuePrayer"], preparation: ["cuePraise"],
    gaps: ["cueMissingPrayer"],
  },
  reader: {
    label: "cueRoleReader", guide: "cueGuideReader",
    primary: ["cueReading"], preparation: ["cuePrayer"],
    gaps: ["cueMissingReading"],
  },
  speaker: {
    label: "cueSermon", guide: "cueGuideSpeaker",
    primary: ["cueSermon"], preparation: ["cueReading", "cueResponse"],
    gaps: ["cueMissingReading", "cueMissingSermonSlides"],
  },
  blessing: {
    label: "cueBlessing", guide: "cueGuideBlessing",
    primary: ["cueBlessing"], preparation: ["cueResponse", "cueSending"],
    gaps: [],
  },
  service: {
    label: "wwOps", guide: "cueGuideService",
    primary: ["cuePrepare", "cueVideo", "cueWelcome", "cueAnnouncements", "cuePraise", "cueReading",
      "cueSermon", "cueResponse", "cueSending"], preparation: ["cuePrayer", "cueBlessing"],
    gaps: ["cueMissingAds", "cueMissingSongs", "cueMissingReading", "cueMissingAdSlides", "cueMissingSermonSlides"],
  },
} satisfies Record<string, { label: MessageKey; guide: MessageKey; primary: MessageKey[]; preparation: MessageKey[]; gaps: MessageKey[] }>;

export const cueNameLimit = 60;

function isCueRole(key: string): key is keyof typeof worshipCueRoles {
  return Object.hasOwn(worshipCueRoles, key);
}

export function validCueAssignee(value: string) {
  if (value.startsWith("role:")) return isCueRole(value.slice(5));
  const name = value.slice(7);
  return value.startsWith("person:") && name.length <= cueNameLimit && !!name.trim() && !/\p{Cc}/u.test(name);
}

function customCue(item: Exclude<CueLayoutItem, string>): Cue {
  const cue: Cue = { title: "cueCustom", label: item.title, seconds: 0 };
  const value = item.assignee;
  if (value?.startsWith("person:")) cue.owner = value.slice(7).trim().replace(/\s+/g, " ");
  if (value?.startsWith("role:")) {
    const key = value.slice(5);
    if (isCueRole(key)) {
      cue.assignedRole = key;
      cue.team = worshipCueRoles[key].label;
    }
  }
  return cue;
}

// Shared translation keys cannot identify individual custom rows or their jump targets.
export function cueFocusKey(cue: { title: MessageKey; id: string }) {
  return cue.title === "cueCustom" ? cue.id : cue.title;
}

function cueOwner(cue: Cue) {
  return cue.owner?.trim().replace(/\s+/g, " ") ?? "";
}

export function worshipCuePeople(cues: readonly Cue[]) {
  return [...new Set(cues.map(cueOwner).filter(Boolean))];
}

export function validCueSlot(id: string) {
  return cueItemIds.some(item => item === id) || cueCustomId.test(id);
}

export function validCueViewKey(value: string) {
  return value.startsWith("role:") ? isCueRole(value.slice(5))
    : value.startsWith("lead:") && validCueSlot(value.slice(5));
}

// A named view follows the person's duty, not a directory ID or a private
// display name. Reordering the timeline must not change the chosen duty.
export function worshipCueFocus(cues: readonly (Cue & { id: string })[], value: string, myNames: readonly string[] = [], views?: CueViews) {
  const role = value.startsWith("role:") ? value.slice("role:".length) : "";
  const person = value.startsWith("person:") ? value.slice("person:".length) : "";
  const matched = cues.filter(cue => {
    if (value === "mine") return myNames.includes(cueOwner(cue));
    if (person) return cueOwner(cue) === person;
    if (role === "music" && cue.audio?.some(item => item.piano)) return true;
    if (role === "service" && cue.audio?.some(item => item.playback)) return true;
    return cue.assignedRole === role;
  });
  const direct = matched.map(cueFocusKey);
  const chosenRoles = Object.entries(worshipCueRoles).filter(([key, rules]) =>
    role ? key === role : key !== "service" && rules.primary.some(title => direct.includes(title)));
  if (!chosenRoles.length && !direct.length) return null;

  const rules = chosenRoles.map(([, rule]) => rule);
  const ids = matched.map(cue => cue.id);
  const anchor = cueItemIds.find(id => ids.includes(id)) ?? ids.sort()[0];
  const viewKey = role ? value : "lead:" + anchor;
  const view = views?.[viewKey];
  const primary = new Set<string>(!role ? direct : [...rules.flatMap(rule => rule.primary), ...direct]);
  const preparation = new Set<string>(rules.flatMap(rule => rule.preparation));
  for (const cue of cues) {
    const mark = view?.marks?.[cue.id];
    if (!mark) continue;
    const key = cueFocusKey(cue);
    primary.delete(key);
    preparation.delete(key);
    if (mark === "primary") primary.add(key);
    if (mark === "preparation") preparation.add(key);
  }
  return {
    value, viewKey, primary, preparation, guideText: view?.guide,
    guides: rules.map(rule => rule.guide),
    gaps: new Set<MessageKey>(rules.flatMap(rule => rule.gaps)),
  };
}
