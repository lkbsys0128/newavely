"use server";

import { canManageBulletin } from "@/lib/bulletin";
import { validPrayerRoster, type PrayerRoster } from "@/lib/bulletin-prayer-roster";
import { readIndividualAccess } from "@/lib/supabase/individual-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";

type Result = { data: PrayerRoster } | { error: "failed" | "conflict" | "invalid" };

export async function bulletinPrayerRoster(input?: PrayerRoster): Promise<Result> {
  try {
    if (input !== undefined && !validPrayerRoster(input)) return { error: "invalid" };
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "failed" };
    const { data: member, error } = await supabase.from("members").select("role,status")
      .eq("auth_user_id", user.id).maybeSingle();
    if (error || (!canManageBulletin(member) && !(await readIndividualAccess(supabase)).includes("bulletin"))) {
      return { error: "failed" };
    }
    const result = await supabase.rpc("bulletin_prayer_roster_settings", input ? {
      p_version: input.version, p_start: input.start, p_names: input.names,
    } : {});
    if (result.error) return { error: result.error.code === "40001" ? "conflict" : "failed" };
    const roster = result.data;
    if (roster?.version === 0 && !input) return { data: { version: 0, start: "", names: [] } };
    if (!validPrayerRoster(roster)) return { error: "failed" };
    return { data: { start: roster.start, names: roster.names, version: roster.version } };
  } catch { return { error: "failed" }; }
}
