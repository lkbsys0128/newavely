import { TitleHelp } from "@/components/page-help-button";
import { AppPageGate } from "@/components/app-page-gate";
import { AccountWithdrawalPanel } from "@/components/account-withdrawal";
import { MemberDetailPageContent } from "@/components/member-detail";
import { getAppPageData } from "@/lib/app-page-data";
import { withdrawalRequestSchema } from "@/lib/account-withdrawal";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const data = await getAppPageData({ page: "profile" });
  let withdrawalPanel = null;
  if (data.status === "ready") {
    const { supabase } = await getRequestAuth();
    const { data: request, error } = await supabase.rpc("account_withdrawal", { p_operation: "mine" });
    const parsed = withdrawalRequestSchema.nullable().safeParse(request);
    withdrawalPanel = <AccountWithdrawalPanel request={parsed.success ? parsed.data : null} unavailable={!!error || !parsed.success} />;
  }

  return (
    <AppPageGate data={data}>
      {(readyData) => {
        const member =
          readyData.members.find((item) => item.authUserId === readyData.user.id) ??
          readyData.members.find((item) => item.email === readyData.user.email);

        if (!member) {
          return (
            <main className="main-content">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">내 프로필</p>
                    <h1>연결된 멤버를 찾을 수 없습니다<TitleHelp /></h1>
                    <p className="meta">관리자에게 Google 계정과 멤버 교적 연결을 요청해주세요.</p>
                  </div>
                </div>
              </section>
            </main>
          );
        }

        return (
          <MemberDetailPageContent
            user={readyData.user}
            member={member}
            groups={[]}
            members={[member]}
            customFieldDefinitions={readyData.customFieldDefinitions}
            memberLinkRequests={member.status === "new" ? readyData.memberLinkRequests : []}
            memberStatusMessages={readyData.memberStatusMessages}
            withdrawalPanel={member.authUserId === readyData.user.id ? withdrawalPanel : null}
            personalProfile
            personalAttendanceEnabled={spaceEnabled}
            backHref={null}
            showLinkRequest={member.status === "new"}
          />
        );
      }}
    </AppPageGate>
  );
}
