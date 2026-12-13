"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import { allowed, capabilities, changeChoices, eligibleRoles, type Capability } from "@/lib/permission-center";
import { hasPermission, roles } from "@/lib/rbac";
import { isRegisteredMember } from "@/lib/registration-access";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const transition = z.object({
  operation: z.enum(["request","cancel","approve","reject","change"]),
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

  if (operation === "request" || operation === "cancel") {
    if (actor.id !== memberId || actor.role !== expectedRole) return { error: "pcDenied" };
    if (operation === "request" && (!capability || !reason || allowed(actor.role,capability) || !eligibleRoles(capability).includes(nextRole))) {
      return { error: "pcError" };
    }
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
