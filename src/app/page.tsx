import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview, MemberDashboardNotes } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { Suspense } from "react";
import { Cover } from "@/components/member-space/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { AuthPanel } from "@/components/auth-panel";
import { PublicWeeklyEdition, readEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";

export const dynamic = "force-dynamic";

async function MemberCover() {
  const [edition, viewer] = await Promise.all([readEdition(), spaceViewer()]);
  return <Cover viewer={viewer} {...edition} />;
}

export default async function HomePage() {
  const data = await getAppPageData({ page: "dashboard" });
  const edition = <Suspense fallback={<WeeklyEditionLink state="loading" />}>{spaceEnabled ? <MemberCover /> : <PublicWeeklyEdition />}</Suspense>;

  return (
    <AppPageGate data={data} authPanel={spaceEnabled ? edition : <AuthPanel edition={edition} />}>
      {(readyData) => (
        <>
          {edition}
          {readyData.user.role === "member" ? (
            <MemberDashboardNotes messages={readyData.memberStatusMessages} />
          ) : (
            <DashboardOverview
              user={readyData.user}
              members={readyData.members}
              groups={readyData.groups}
              attendanceEvents={readyData.attendanceEvents}
              memberStatusMessages={readyData.memberStatusMessages}
              dashboardMetrics={readyData.dashboardMetrics}
              globalStats={readyData.globalStats}
            />
          )}
        </>
      )}
    </AppPageGate>
  );
}
