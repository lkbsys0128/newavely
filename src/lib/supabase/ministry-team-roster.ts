import "server-only";
import { cache } from "react";
import { getRequestAuth } from "./request-auth";
import { getRenderNavigation } from "./render-navigation";
import { visibleWorshipTeams } from "@/lib/navigation";
import type { WorshipTeam } from "@/lib/worship-workspaces";

export const readMinistryTeamRoster = cache(async (team: WorshipTeam): Promise<string[] | null> => {
  try {
    const navigation = await getRenderNavigation();
    if (!visibleWorshipTeams(navigation.items.find(item => item.href === "/worship")).includes(team)) return null;
    const { supabase, user } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("read_ministry_team_roster", { p_team: team });
    return !error && Array.isArray(data) && data.every(name => typeof name === "string" && name.trim()) ? data : null;
  } catch {
    return null;
  }
});
