"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { worshipTeamIds } from "@/lib/worship-workspaces";

type AssignmentStatus = "saved" | "forbidden" | "conflict" | "error";

const assignment = z.object({
  member: z.uuid(),
  teams: z.array(z.enum(worshipTeamIds)).max(worshipTeamIds.length),
  expected: z.array(z.enum(worshipTeamIds)).max(worshipTeamIds.length),
});

export async function saveWorshipTeamAssignments(_: AssignmentStatus | null, data: FormData): Promise<AssignmentStatus> {
  const parsed = assignment.safeParse({
    member: data.get("member"), teams: data.getAll("team"), expected: data.getAll("expected"),
  });
  if (!parsed.success) return "error";
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return "forbidden";
    const { member, teams, expected } = parsed.data;
    const { error } = await supabase.rpc("set_worship_team_assignments", {
      p_member: member, p_teams: teams, p_expected: expected,
    });
    if (error?.code === "42501") return "forbidden";
    if (error?.message === "changed") return "conflict";
    if (error) return "error";
    revalidatePath("/", "layout");
    return "saved";
  } catch {
    return "error";
  }
}
