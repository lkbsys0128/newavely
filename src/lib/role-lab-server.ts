import "server-only";
import { cookies } from "next/headers";
import { createServiceRoleClient } from "./supabase/service-role";
import { readRoleLabConfig, parseRoleLabMember, roleLabCookie, type RoleLabIdentity } from "./role-lab-config";
import { verifyRoleLabController } from "./role-lab-token";
import { isRegisteredMember } from "./registration-access";

export async function getRoleLabController() {
  const config = readRoleLabConfig(process.env);
  if (!config) return null;
  const token = verifyRoleLabController((await cookies()).get(roleLabCookie)?.value, config.project, config.secret);
  if (!token) return null;
  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc("role_lab_read_identity", { p_auth_user_id: token.owner }).maybeSingle();
  const owner = parseRoleLabMember(data);
  if (error || !owner || owner.role !== "owner" || !isRegisteredMember(owner) || owner.custom_fields?.role_lab === true) return null;
  return { config, admin, owner, token };
}

export function validRoleLabFixture(identity: RoleLabIdentity, user: { id: string; email?: string; app_metadata: Record<string, unknown> }, member: {
  auth_user_id: string; role: string; status: string; group_id: string | null; custom_fields: Record<string, unknown>;
} | null) {
  return user.id === identity.authUserId && user.email === identity.email && user.app_metadata.newavely_role_lab === true &&
    member?.auth_user_id === identity.authUserId && member.group_id === identity.groupId && member.custom_fields?.role_lab === true &&
    (identity.role === "pending"
      ? member.role === "member" && member.status === "new"
      : member.role === identity.role && isRegisteredMember(member));
}

export async function auditRoleLab(controller: NonNullable<Awaited<ReturnType<typeof getRoleLabController>>>, action: string, targetId: string | null) {
  const { error } = await controller.admin.from("audit_logs").insert({
    actor_member_id: controller.owner.id, actor_auth_user_id: controller.owner.auth_user_id,
    action, target_table: "members", target_id: targetId,
    metadata: { role_lab: true, controller_session: controller.token.nonce },
  });
  if (error) throw new Error("role_lab_audit_failed");
}
