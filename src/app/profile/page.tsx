import { LocalizedText } from "@/components/language-provider";
import { TitleHelp } from "@/components/page-help-button";
import { AppPageGate } from "@/components/app-page-gate";
import { AccountWithdrawalPanel } from "@/components/account-withdrawal";
import { PrivateProfileCover } from "@/components/clay/room-cover";
import { MemberDetailPageContent } from "@/components/member-detail";
import { getAppPageData } from "@/lib/app-page-data";
import { withdrawalRequestSchema } from "@/lib/account-withdrawal";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  const room = (await searchParams)?.room;
  const roomEnabled = spaceEnabled && process.env.ROLE_LAB_ENABLED !== "true";
  if (roomEnabled && (room === "gifts" || room === "garden")) {
    const viewer = await spaceViewer();
    if (typeof viewer === "object") {
      const { PrivateRoom } = await import("@/components/clay/collection");
      return <PrivateRoom key={viewer.account + viewer.member} actor={viewer} garden={room === "garden"} />;
    }
  }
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
                    <p className="eyebrow"><LocalizedText id="uiProfile" /></p>
                    <h1><LocalizedText id="uiProfileMissing" /><TitleHelp /></h1>
                    <p className="meta"><LocalizedText id="uiProfileHelp" /></p>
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
            roomCover={roomEnabled && member.authUserId === readyData.user.id &&
              (member.status === "active" || member.status === "care") ?
              <PrivateProfileCover actor={{account:readyData.user.id, member:member.id}} /> : null}
            backHref={null}
            showLinkRequest={member.status === "new"}
          />
        );
      }}
    </AppPageGate>
  );
}
