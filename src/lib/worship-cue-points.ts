import type { MessageKey } from "./i18n";
import { pointRoles, type DisplayFocus, type PointRole } from "./worship-cue-personal";
import type { worshipCues } from "./worship-cue";

type Point = {
  tone: "check" | "standby" | "go";
  label: MessageKey;
  teams: MessageKey;
  text: MessageKey;
  mic?: string;
  time?: string;
  priority: "direct" | "prepare" | "other";
};

// Derive annotations only from visible rows. They never become timed slots, assignments or saved edits.
export function cueRunPoints(cues: ReturnType<typeof worshipCues>, focus: DisplayFocus | null) {
  const points = new Map<string, Point[]>();
  const add = (id: string, point: Point) => points.set(id, [...(points.get(id) ?? []), point]);
  const find = (title: MessageKey) => cues.find(cue => cue.title === title);
  const prepare = find("cuePrepare");
  const video = find("cueVideo");
  const welcome = find("cueWelcome");
  const opening = find("cueAnnouncements");
  const closing = find("cueClosing");
  const sending = find("cueSending");
  const roles = pointRoles(focus);
  function priority(direct: PointRole[], prepare: PointRole[] = []): Point["priority"] {
    if (roles.includes("service") || direct.some(role => roles.includes(role))) return "direct";
    return prepare.some(role => roles.includes(role)) ? "prepare" : "other";
  }
  const mic = (welcome ?? opening)?.mic?.trim();

  if (prepare) {
    add(prepare.id, { tone:"check", label:"pointCheck", teams:"pointHostSound", priority:priority(["opening","sound"]),
      text:mic ? "pointMic" : "pointMicGeneric", mic });
    add(prepare.id, { tone:"standby", label:prepare.seconds >= 60 ? "pointOneMinute" : "pointStage",
      teams:"pointStageTeams", text:"pointStageAction", time:prepare.lines?.[1],
      priority:priority(["opening","music"],["sound","camera"]) });
  }
  if (video && welcome && cues.indexOf(video) < cues.indexOf(welcome)) {
    add(video.id, { tone:"go", label:"pointVideoEnd", teams:"pointVideoTeams",
      text:mic ? "pointLights" : "pointLightsGeneric", mic, priority:priority(["opening","sound","slides","camera"],["music"]) });
  }
  if (opening) {
    add(opening.id, { tone:"standby", label:"pointPause", teams:"pointHostSlides", text:"pointSlides",
      priority:priority(["opening","slides"],["ads"]) });
  }
  if (closing) {
    const afterSong = sending && cues.indexOf(sending) < cues.indexOf(closing);
    add(afterSong ? sending.id : closing.id, { tone:"standby", label:afterSong ? "pointAfterSong" : "pointStage",
      teams:"pointStandbyTeams", text:"pointClosingStage", priority:priority(["closing","camera"],["music","sound","slides"]) });
    add(closing.id, { tone:"go", label:"pointStart", teams:"pointClosingTeams", text:"pointClosing",
      priority:priority(["closing","slides","sound","camera"],["ads"]) });
  }
  return points;
}
