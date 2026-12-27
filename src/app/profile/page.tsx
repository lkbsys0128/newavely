import { AppPageGate } from "@/components/app-page-gate";
import { AccountWithdrawalPanel } from "@/components/account-withdrawal";
import { MemberDetailPageContent } from "@/components/member-detail";
import { getAppPageData } from "@/lib/app-page-data";
import { withdrawalRequestSchema } from "@/lib/account-withdrawal";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { MemberPrayerHistory } from "@/components/member-space/prayer-attendance-history";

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
                    <h1>연결된 멤버를 찾을 수 없습니다</h1>
                    <p className="meta">관리자에게 Google 계정과 멤버 교적 연결을 요청해주세요.</p>
                  </div>
                </div>
              </section>
            </main>
          );
        }

        return (
          <MemberDetailPageContent
            prayerHistory={spaceEnabled && readyData.user.role !== "member" && !member.attendanceHistoryHidden &&
              (member.id === readyData.currentMemberId || ["owner", "admin"].includes(readyData.user.role)) ? (
              <MemberPrayerHistory actor={{ account: readyData.user.id, member: readyData.currentMemberId }} target={member.id} />
            ) : null}
            user={readyData.user}
            member={member}
            attendanceEvents={readyData.attendanceEvents}
            groups={readyData.groups}
            members={readyData.members}
            customFieldDefinitions={readyData.customFieldDefinitions}
            memberLinkRequests={readyData.memberLinkRequests}
            memberStatusMessages={readyData.memberStatusMessages}
            withdrawalPanel={member.authUserId === readyData.user.id ? withdrawalPanel : null}
            personalProfile
            backHref={null}
            showLinkRequest={member.status === "new"}
          />
        );
      }}
    </AppPageGate>
  );
}
