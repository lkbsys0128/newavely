import "server-only";
import { cache } from "react";
import { getRequestAuth } from "./request-auth";
import { parseWorshipTeam, type WorshipTeam } from "@/lib/worship-workspaces";

export const readWorshipTeamAssignments = cache(async (memberId?: string): Promise<WorshipTeam[] | null> => {
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("worship_team_assignments", memberId ? { p_member: memberId } : {});
    if (error || !Array.isArray(data)) return null;
    return data.flatMap(value => {
      const team = typeof value === "string" ? parseWorshipTeam(value) : undefined;
      return team ? [team] : [];
    });
  } catch {
    return null;
  }
});
