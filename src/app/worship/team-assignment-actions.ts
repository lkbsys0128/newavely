"use server";

import { revalidatePath } from "next/cache";
import type { TeamSnapshot } from "@/lib/member-teams";
import { roles } from "@/lib/rbac";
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

const batchTargets = z.array(z.strictObject({
  id: z.uuid(), name: z.string(), authUserId: z.uuid().nullable(), groupId: z.uuid().nullable(),
  role: z.enum(roles), status: z.enum(["active", "care"]),
})).min(1).max(200).refine(rows => new Set(rows.map(row => row.id)).size === rows.length);
const snapshotSchema = z.record(z.uuid(), z.strictObject({
  teams: z.array(z.enum(worshipTeamIds)).max(worshipTeamIds.length), labels: z.array(z.string()).max(6),
}));
const batchPatch = z.partialRecord(z.enum(worshipTeamIds), z.boolean()).refine(value => Object.keys(value).length > 0);

type BatchError = { error: "memberBulk.invalid" | "memberBulk.changed" | "memberBulk.failed" | "wwAssignmentDenied" | "wwAssignmentUnavailable" };

export async function loadMemberTeams(members: unknown): Promise<{ snapshot: TeamSnapshot } | BatchError> {
  const targets = batchTargets.safeParse(members);
  if (!targets.success) return { error: "memberBulk.invalid" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "wwAssignmentDenied" };
    const { data, error } = await supabase.rpc("member_team_batch", { p_members: targets.data });
    if (error?.code === "42501") return { error: "wwAssignmentDenied" };
    if (error?.message === "bulk_changed") return { error: "memberBulk.changed" };
    const result = snapshotSchema.safeParse(data);
    if (!error && result.success && targets.data.every(row => result.data[row.id])) return { snapshot: result.data };
  } catch { /* Never substitute display labels or empty grants on a failed read. */ }
  return { error: "wwAssignmentUnavailable" };
}

export async function saveMemberTeams(members: unknown, changes: unknown, expected: unknown): Promise<{ count: number } | BatchError> {
  const parsed = z.strictObject({ members: batchTargets, changes: batchPatch, expected: snapshotSchema })
    .safeParse({ members, changes, expected });
  if (!parsed.success) return { error: "memberBulk.invalid" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "wwAssignmentDenied" };
    const { data, error } = await supabase.rpc("member_team_batch", {
      p_members: parsed.data.members, p_changes: parsed.data.changes, p_expected: parsed.data.expected,
    });
    if (error?.code === "42501") return { error: "wwAssignmentDenied" };
    if (error?.message === "bulk_changed" || error?.message === "changed") return { error: "memberBulk.changed" };
    if (error || !Number.isInteger(data?.count)) return { error: "memberBulk.failed" };
    revalidatePath("/", "layout");
    return { count: data.count };
  } catch {
    return { error: "memberBulk.failed" };
  }
}
