import type { MessageKey } from "./i18n";
import type { worshipCueFocus, worshipCues } from "./worship-cue";

type Point = {
  tone: "check" | "standby" | "go";
  label: MessageKey;
  teams: MessageKey;
  text: MessageKey;
  mic?: string;
  time?: string;
  related: boolean;
};

// Derive annotations only from visible rows. They never become timed slots, assignments or saved edits.
export function cueRunPoints(cues: ReturnType<typeof worshipCues>, focus: ReturnType<typeof worshipCueFocus>) {
  const points = new Map<string, Point[]>();
  const add = (id: string, point: Point) => points.set(id, [...(points.get(id) ?? []), point]);
  const find = (title: MessageKey) => cues.find(cue => cue.title === title);
  const prepare = find("cuePrepare");
  const video = find("cueVideo");
  const welcome = find("cueWelcome");
  const opening = find("cueAnnouncements");
  const closing = find("cueClosing");
  const sending = find("cueSending");
  const staff = focus?.value === "role:service";
  const leads = (title: string) => staff || (focus?.value !== "role:music" && !!focus?.primary.has(title));
  const host = leads("cueWelcome") || leads("cueAnnouncements");
  const mic = (welcome ?? opening)?.mic?.trim();

  if (prepare) {
    add(prepare.id, { tone:"check", label:"pointCheck", teams:"pointHostSound", related:host,
      text:mic ? "pointMic" : "pointMicGeneric", mic });
    add(prepare.id, { tone:"standby", label:prepare.seconds >= 60 ? "pointOneMinute" : "pointStage",
      teams:"pointStageTeams", text:"pointStageAction", time:prepare.lines?.[1],
      related:host || leads("cuePraise") || focus?.value === "role:music" });
  }
  if (video && welcome && cues.indexOf(video) < cues.indexOf(welcome)) {
    add(video.id, { tone:"go", label:"pointVideoEnd", teams:"pointVideoTeams",
      text:mic ? "pointLights" : "pointLightsGeneric", mic, related:leads("cueWelcome") });
  }
  if (opening) {
    add(opening.id, { tone:"standby", label:"pointPause", teams:"pointHostSlides", text:"pointSlides",
      related:leads("cueAnnouncements") });
  }
  if (closing) {
    const afterSong = sending && cues.indexOf(sending) < cues.indexOf(closing);
    add(afterSong ? sending.id : closing.id, { tone:"standby", label:afterSong ? "pointAfterSong" : "pointStage",
      teams:"pointStandbyTeams", text:"pointClosingStage", related:leads("cueClosing") });
    add(closing.id, { tone:"go", label:"pointStart", teams:"pointClosingTeams", text:"pointClosing",
      related:leads("cueClosing") });
  }
  return points;
}
