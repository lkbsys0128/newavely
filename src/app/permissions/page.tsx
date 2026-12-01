import { AppPageGate } from "@/components/app-page-gate";
import { PermissionsPageContent } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { hasPermission } from "@/lib/rbac";
import { UnregisteredAccounts, type UnregisteredAccount } from "@/components/unregistered-accounts";

export const dynamic = "force-dynamic";

export default async function PermissionsPage() {
  const data = await getAppPageData({ page: "permissions" });
  let accounts: UnregisteredAccount[] = [];
  let accountError = false;
  if (data.status === "ready" && hasPermission(data.user.role, "roles:manage")) {
    const { supabase } = await getRequestAuth();
    const result = await supabase.rpc("get_unregistered_accounts");
    accountError = Boolean(result.error);
    accounts = (result.data ?? []) as UnregisteredAccount[];
  }

  return (
    <AppPageGate data={data}>
      {(readyData) => (
        <>
        {hasPermission(readyData.user.role, "roles:manage") ? (
          accountError ? <section className="panel"><p role="alert">미승인 계정 목록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.</p></section>
            : <UnregisteredAccounts accounts={accounts} />
        ) : null}
        <PermissionsPageContent
          user={readyData.user}
          members={readyData.members}
          groups={readyData.groups}
          memberLinkRequests={readyData.memberLinkRequests}
          deletedAuthUsers={readyData.deletedAuthUsers}
          globalStats={readyData.globalStats}
        />
        </>
      )}
    </AppPageGate>
  );
}
