import "server-only";
import { createHash } from "node:crypto";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
import { weeklyCueRoles, type CueRoster } from "@/lib/worship-cue-personal";

// Only check the viewer's own part on this Sunday. No team list, notes or IDs leave the server.
async function playingThisWeek(day: string, member: string) {
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return false;
    const { data, error } = await supabase.rpc("read_music_team_workspace", { p_day:day });
    return !error && data?.day === day && data.self === member && Array.isArray(data.rotation)
      && data.rotation.some((slot: { day:string; member:string }) => slot?.day === day && slot.member === member);
  } catch { return false; }
}

export async function myCueRoster(day: string, current: string, member?: string, manager = false): Promise<CueRoster> {
  if (!member) return { roles:[], lead:false };
  const preferenceKey = createHash("sha256").update("cue-mode:"+member).digest("hex").slice(0,24);
  const access = day === current ? await myWorshipAccess() : null;
  if (!access) return { roles:[], lead:false, preferenceKey };
  const playing = access.teams.includes("music") && !access.duties.some(duty => duty.day === day && duty.task === "music")
    && await playingThisWeek(day,member);
  return { preferenceKey, roles:weeklyCueRoles(day, access.duties, playing), lead:manager && access.teams.includes("service") };
}
