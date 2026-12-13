"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { isRegisteredMember } from "@/lib/registration-access";
import { readRoleLabConfig, parseRoleLabMember, roleLabCookie, roleLabLifetime, roleLabReturnUrl } from "@/lib/role-lab-config";
import { signRoleLabController } from "@/lib/role-lab-token";
import { getRoleLabController, auditRoleLab, validRoleLabFixture } from "@/lib/role-lab-server";

export async function beginRoleLab() {
  const config = readRoleLabConfig(process.env);
  if (!config) throw new Error("role_lab_not_configured");
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.app_metadata.newavely_role_lab === true) throw new Error("role_lab_owner_required");
  const { data: member } = await readCurrentMemberRow(supabase, user.id);
  if (member?.role !== "owner" || !isRegisteredMember(member)) throw new Error("role_lab_owner_required");
  const audit = await supabase.rpc("record_audit_log", { p_action: "role_lab.begin", p_target_table: "members", p_target_id: member.id, p_metadata: { role_lab: true } });
  if (audit.error) throw new Error("role_lab_audit_failed");
  (await cookies()).set(roleLabCookie, signRoleLabController(user.id, config.project, config.secret), {
    httpOnly: true, secure: process.env.NODE_ENV !== "development", sameSite: "strict", path: "/", maxAge: roleLabLifetime,
  });
  redirect("/role-lab");
}

export async function switchRoleLab(identityId: string): Promise<{ ok: boolean }> {
  try {
    if (typeof identityId !== "string" || identityId.length > 64) return { ok: false };
    const controller = await getRoleLabController();
    if (!controller) return { ok: false };
    const supabase = await createClient();
    if (identityId === "guest") {
      await auditRoleLab(controller, "role_lab.switch.guest", null);
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) return { ok: false };
    } else {
      const identity = controller.config.identities.find(item => item.id === identityId);
      if (!identity) return { ok: false };
      const { data: { user }, error } = await controller.admin.auth.admin.getUserById(identity.authUserId);
      const { data, error: memberError } = await controller.admin.rpc("role_lab_read_identity", { p_auth_user_id: identity.authUserId }).maybeSingle();
      const member = parseRoleLabMember(data);
      if (error || memberError || !user || !validRoleLabFixture(identity, user, member)) return { ok: false };
      await auditRoleLab(controller, `role_lab.switch.${identity.role}`, member!.id);
      const { data: link, error: linkError } = await controller.admin.auth.admin.generateLink({ type: "magiclink", email: identity.email });
      if (linkError || link.user?.id !== identity.authUserId || !link.properties?.hashed_token) return { ok: false };
      const result = await supabase.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
      if (result.error || result.data.user?.id !== identity.authUserId) {
        await supabase.auth.signOut({ scope: "local" });
        return { ok: false };
      }
    }
    revalidatePath("/", "layout");
    return { ok: true };
  } catch { return { ok: false }; }
}

export async function exitRoleLab() {
  let configured = false;
  try {
    configured = Boolean(readRoleLabConfig(process.env));
    if (configured) {
      const controller = await getRoleLabController();
      if (controller) await auditRoleLab(controller, "role_lab.exit", null);
    }
  } catch { /* Returning to the unchanged production session must remain available. */ }
  if (configured) {
    try { await (await createClient()).auth.signOut({ scope: "local" }); }
    catch { /* Clear the controller even if the auth service is unavailable. */ }
  }
  (await cookies()).delete(roleLabCookie);
  redirect(roleLabReturnUrl);
}
