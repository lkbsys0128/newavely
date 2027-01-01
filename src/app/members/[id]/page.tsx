import { LocalizedText } from "@/components/language-provider";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { AppPageGate } from "@/components/app-page-gate";
import { MemberDetailPageContent } from "@/components/member-detail";
import { getMemberMinistryValues } from "@/lib/member-field-options";
import { WorshipTeamAssignmentPanel } from "@/components/worship-team-assignment-panel";
import { hasPermission } from "@/lib/rbac";
import { getAppPageData } from "@/lib/app-page-data";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { MemberPrayerHistory } from "@/components/member-space/prayer-attendance-history";

export const dynamic = "force-dynamic";

export default async function MemberDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const backHref = (await searchParams).from === "groups" ? "/groups" : "/members";
  const data = await getAppPageData({ page: "member-detail", memberId: id });

  return (
    <AppPageGate data={data}>
      {(readyData) => {
        const member = readyData.members.find((item) => item.id === id);

        if (!member) {
          return (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow"><LocalizedText id="uiMemberDetail" /></p>
                  <h1><LocalizedText id="uiMemberMissing" /><TitleHelp /></h1>
                </div>
                <Link className="secondary-button" href={backHref}>
                  <LocalizedText id="uiList" />
                </Link>
              </div>
            </section>
          );
        }

        return (
          <MemberDetailPageContent
            prayerHistory={spaceEnabled && !member.attendanceHistoryHidden &&
              (member.id === readyData.currentMemberId || ["owner", "admin"].includes(readyData.user.role)) ? (
              <MemberPrayerHistory actor={{ account: readyData.user.id, member: readyData.currentMemberId }} target={member.id} />
            ) : null}
            backHref={backHref}
            user={readyData.user}
            member={member}
            teamAssignmentPanel={hasPermission(readyData.user.role, "roles:manage") &&
              (member.role !== "owner" || readyData.user.role === "owner") ? <WorshipTeamAssignmentPanel memberId={member.id} labels={getMemberMinistryValues(member.customFields)} /> : undefined}
            attendanceEvents={readyData.attendanceEvents}
            groups={readyData.groups}
            members={readyData.members}
            customFieldDefinitions={readyData.customFieldDefinitions}
          />
        );
      }}
    </AppPageGate>
  );
}
