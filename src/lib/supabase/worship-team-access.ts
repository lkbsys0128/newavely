import "server-only";
import { cache } from "react";
import { getRequestAuth } from "./request-auth";
import { worshipTeamIds, type WorshipTeam } from "@/lib/worship-workspaces";
import { isDuty, type Duty } from "@/lib/worship-duties";

// Shared by the layout, home widgets and worship workspace within one request.
export const myWorshipAccess = cache(async (): Promise<{ teams: WorshipTeam[]; duties: Duty[]; shared: boolean } | null> => {
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("my_worship_access");
    if (error || !Array.isArray(data?.teams) || !Array.isArray(data?.duties)) return null;
    return { teams: worshipTeamIds.filter(team => data.teams.includes(team)), duties: data.duties.filter(isDuty),
      shared: data.shared === true || data.teams.length > 0 };
  } catch {
    return null;
  }
});

export const readWorshipTeamAssignments = cache(async (memberId?: string): Promise<WorshipTeam[] | null> => {
  if (!memberId) return (await myWorshipAccess())?.teams ?? null;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("worship_team_assignments", { p_member: memberId });
    if (error || !Array.isArray(data)) return null;
    return worshipTeamIds.filter(team => data.includes(team));
  } catch {
    return null;
  }
});
