"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import { capabilities, changeChoices, individualKeys, requiresOwnerGrant, type Capability } from "@/lib/permission-center";
import { hasPermission, roles } from "@/lib/rbac";
import { isRegisteredMember } from "@/lib/registration-access";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const transition = z.object({
  operation: z.enum(["cancel","approve","reject","change"]),
  memberId: z.string().uuid(), expectedRole: z.enum(roles), nextRole: z.enum(roles),
  requestId: z.string().uuid().optional(),
  capability: z.custom<Capability>(value => capabilities.includes(value as Capability)).optional(),
  reason: z.string().trim().min(1).max(400).optional(),
});

export async function submitPermissionChange(input: z.infer<typeof transition>): Promise<{ error?: MessageKey }> {
  const parsed = transition.safeParse(input);
  if (!parsed.success) return { error: "pcError" };
  const { operation, memberId, expectedRole, nextRole, requestId, capability, reason } = parsed.data;
  const { user, supabase } = await getRequestAuth();
  if (!user) return { error: "pcDenied" };
  const { data: actor, error } = await readCurrentMemberRow(supabase,user.id);
  if (error || !actor || !isRegisteredMember(actor)) return { error: "pcDenied" };

  if (operation === "cancel") {
    if (actor.id !== memberId || actor.role !== expectedRole) return { error: "pcDenied" };
  } else {
    if (!changeChoices(actor.role,expectedRole).includes(nextRole)) return { error: "pcDenied" };
    if (operation !== "change" && (actor.id === memberId || !hasPermission(actor.role,"roles:manage"))) return { error: "pcDenied" };
  }

  // The RPC rechecks the actor, current role, group and exact pending request under lock.
  const result = await supabase.rpc("manage_permission_request", {
    p_operation: operation, p_member_id: memberId, p_expected_role: expectedRole, p_next_role: nextRole,
    p_request_id: requestId ?? null, p_capability: capability ?? null, p_reason: reason ?? null,
  });
  if (result.error) {
    if (result.error.code === "23505") return { error: "pcDuplicate" };
    switch (result.error.message) {
      case "last_manager": return { error: "pcLast" };
      case "access_denied": return { error: "pcDenied" };
      case "stale_request": return { error: "pcStale" };
      default: return { error: "pcError" };
    }
  }
  if (operation === "approve" || operation === "change") revalidatePath("/", "layout");
  else revalidatePath("/permissions");
  return {};
}

const individualChange = z.object({
  operation: z.enum(["request","cancel","grant","approve","reject","revoke"]),
  memberId: z.string().uuid(), expectedRole: z.enum(roles), capability: z.enum(individualKeys),
  id: z.string().uuid().optional(), reason: z.string().trim().max(400).optional(),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function submitIndividualChange(input: z.infer<typeof individualChange>): Promise<{error?: MessageKey}> {
  const parsed = individualChange.safeParse(input);
  if (!parsed.success) return {error:"pcError"};
  const {operation,memberId,expectedRole,capability,id,reason,expiresOn} = parsed.data;
  const {user,supabase} = await getRequestAuth();
  if (!user) return {error:"pcDenied"};
  const {data:actor,error} = await readCurrentMemberRow(supabase,user.id);
  if (error || !actor || !isRegisteredMember(actor)) return {error:"pcDenied"};
  const personal = operation === "request" || operation === "cancel";
  if (personal ? actor.id !== memberId || expectedRole !== actor.role
    : actor.id === memberId || !hasPermission(actor.role,"roles:manage")) return {error:"pcDenied"};
  if (requiresOwnerGrant(capability) ? !personal && actor.role !== "owner"
    : expectedRole === "owner" || expectedRole === "admin") return {error:"pcDenied"};
  const result = await supabase.rpc("manage_individual_permission", {
    p_operation:operation, p_member_id:memberId, p_expected_role:expectedRole, p_capability:capability,
    p_id:id ?? null, p_reason:reason || null, p_expires_on:expiresOn ?? null,
  });
  if (result.error) {
    if (result.error.message === "access_denied") return {error:"pcDenied"};
    if (result.error.code === "23505" || result.error.message === "stale_request") return {error:"pcStale"};
    return {error:"pcError"};
  }
  revalidatePath("/", "layout");
  return {};
}
