import { AppPageGate } from "@/components/app-page-gate";
import { WithdrawalReviewQueue } from "@/components/account-withdrawal";
import { withdrawalQueueSchema } from "@/lib/account-withdrawal";
import { PermissionAccounts } from "@/components/dashboard";
import { PermissionCenter } from "@/components/permission-center";
import { isActionableLinkRequest } from "@/lib/member-link-requests";
import { isMergedPlaceholderMember } from "@/lib/member-filters";
import type { IndividualAccess, PermissionRequest } from "@/lib/permission-center";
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
  let withdrawalQueue = null;
  const manager = data.status === "ready" && hasPermission(data.user.role, "roles:manage");
  if (data.status === "ready") {
    const { supabase } = await getRequestAuth();
    const fields = "id, member_id, previous_role, requested_role, capability, reason, status, created_at";
    const [history, queue, unregistered, individual, withdrawals] = await Promise.all([
      supabase.from("permission_requests").select(fields).eq("member_id",data.currentMemberId)
        .order("created_at",{ ascending:false }).limit(5),
      manager ? supabase.from("permission_requests").select(fields).eq("status","pending")
        .neq("member_id",data.currentMemberId).order("created_at") : null,
      manager ? supabase.rpc("get_unregistered_accounts") : null,
      supabase.rpc("individual_permission_overview"),
      manager ? supabase.rpc("account_withdrawal", { p_operation: "queue" }) : null,
    ]);
    if (withdrawals) {
      const parsed = withdrawalQueueSchema.safeParse(withdrawals.data);
      withdrawalQueue = {
        items: parsed.success ? parsed.data : [],
        unavailable: !!withdrawals.error || !parsed.success,
      };
    }
    accountError = Boolean(unregistered?.error);
    accounts = (unregistered?.data ?? []) as UnregisteredAccount[];
    const overview: IndividualAccess[] = individual.data ?? [];
    access = manager ? overview : overview.filter(row => row.member_id === data.currentMemberId);
    unavailable = Boolean(history.error || queue?.error || individual.error);
    requests = [...(history.data ?? []), ...(queue?.data ?? [])] as PermissionRequest[];
  }

  return (
    <AppPageGate data={data}>
      {(readyData) => {
        const { user, currentMemberId, members, groups } = readyData;
        const targets = manager ? members.filter(m =>
          m.status !== "inactive" && !isMergedPlaceholderMember(m)
        ).map(m => ({
          id: m.id, name: m.displayName, role: m.role, groupName: m.groupName,
          linked: !!m.authUserId && (m.status === "active" || m.status === "care"),
          email: m.email,
        })) : [];
        return <PermissionCenter
          key={currentMemberId + ":" + user.role}
          me={{id:currentMemberId, role:user.role, name:user.name}}
          access={access} members={targets} requests={requests} unavailable={unavailable}
          counts={manager ? readyData.globalStats.permissions.roleCounts : []}
          inspector={canInspectRoleViews(readyData.status, readyData.user.role) ? <RoleViewInspector labUrl={roleLabLaunchUrl(process.env)} /> : null}
          linkCount={manager ? readyData.memberLinkRequests.filter(isActionableLinkRequest).length : 0}
          restoreCount={manager ? readyData.deletedAuthUsers.length : 0}
          withdrawalCount={withdrawalQueue?.items.length}
          withdrawals={withdrawalQueue ? <WithdrawalReviewQueue requests={withdrawalQueue.items} unavailable={withdrawalQueue.unavailable} /> : null}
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
