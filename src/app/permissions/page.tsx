import { AppPageGate } from "@/components/app-page-gate";
import { PermissionAccounts } from "@/components/dashboard";
import { PermissionCenter } from "@/components/permission-center";
import { isMergedPlaceholderMember } from "@/lib/member-filters";
import { changeChoices, type IndividualAccess, type PermissionRequest } from "@/lib/permission-center";
import { getAppPageData } from "@/lib/app-page-data";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { hasPermission } from "@/lib/rbac";
import { UnregisteredAccounts, type UnregisteredAccount } from "@/components/unregistered-accounts";
import { RoleViewInspector } from "@/components/role-view-inspector";
import { canInspectRoleViews } from "@/lib/role-view";
import { roleLabLaunchUrl } from "@/lib/role-lab-config";

export const dynamic = "force-dynamic";

export default async function PermissionsPage() {
  const data = await getAppPageData({ page: "permissions" });
  let accounts: UnregisteredAccount[] = [];
  let accountError = false;
  let requests: PermissionRequest[] = [];
  let access: IndividualAccess[] = [];
  let unavailable = false;
  const manager = data.status === "ready" && hasPermission(data.user.role, "roles:manage");
  if (data.status === "ready") {
    const { supabase } = await getRequestAuth();
    const fields = "id, member_id, previous_role, requested_role, capability, reason, status, created_at";
    const [history, queue, unregistered, individual] = await Promise.all([
      supabase.from("permission_requests").select(fields).eq("member_id",data.currentMemberId)
        .order("created_at",{ ascending:false }).limit(5),
      manager ? supabase.from("permission_requests").select(fields).eq("status","pending")
        .neq("member_id",data.currentMemberId).order("created_at") : null,
      manager ? supabase.rpc("get_unregistered_accounts") : null,
      supabase.rpc("individual_permission_overview"),
    ]);
    accountError = Boolean(unregistered?.error);
    accounts = (unregistered?.data ?? []) as UnregisteredAccount[];
    access = individual.data ?? [];
    unavailable = Boolean(history.error || queue?.error || individual.error);
    requests = [...(history.data ?? []), ...(queue?.data ?? [])] as PermissionRequest[];
  }

  return (
    <AppPageGate data={data}>
      {(readyData) => {
        const { user, currentMemberId, members, groups } = readyData;
        const led = new Set(groups.filter(g => g.leaderMemberId === currentMemberId).map(g => g.id));
        const targets = members.filter(m =>
          m.status !== "inactive" && !isMergedPlaceholderMember(m) &&
          (manager || (changeChoices(user.role,m.role).length > 0 &&
            (user.role !== "staff" || (m.groupId && led.has(m.groupId)))))
        ).map(m => ({
          id: m.id, name: m.displayName, role: m.role, groupName: m.groupName,
          linked: manager && !!m.authUserId && (m.status === "active" || m.status === "care"),
          email: manager ? m.email : undefined,
        }));
        return <PermissionCenter
          me={{id:currentMemberId, role:user.role, name:user.name}}
          access={access} members={targets} requests={requests} unavailable={unavailable}
          counts={manager ? readyData.globalStats.permissions.roleCounts : []}
          inspector={canInspectRoleViews(readyData.status, readyData.user.role) ? <RoleViewInspector labUrl={roleLabLaunchUrl(process.env)} /> : null}
          accounts={manager ? <PermissionAccounts
            user={user} members={members} groups={groups}
            memberLinkRequests={readyData.memberLinkRequests} deletedAuthUsers={readyData.deletedAuthUsers}
            unregistered={<UnregisteredAccounts accounts={accounts} error={accountError} />}
          /> : null}
        />;
      }}
    </AppPageGate>
  );
}
