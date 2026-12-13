import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview, MemberDashboardNotes } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { Suspense } from "react";
import { GuestCover, OpenCheckIns } from "@/components/member-space/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { AuthPanel } from "@/components/auth-panel";
import { PublicWeeklyEdition, readEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";

export const dynamic = "force-dynamic";

async function GuestLanding() {
  return <GuestCover {...await readEdition()} />;
}

async function DashboardAttendance() {
  const viewer = await spaceViewer();
  return typeof viewer === "object" ? <OpenCheckIns actor={viewer} /> : null;
}

export default async function HomePage() {
  const data = await getAppPageData({ page: "dashboard" });
  const edition = <Suspense fallback={<WeeklyEditionLink state="loading" />}>{spaceEnabled ? <GuestLanding /> : <PublicWeeklyEdition />}</Suspense>;

  return (
    <AppPageGate data={data} authPanel={spaceEnabled ? edition : <AuthPanel edition={edition} />}>
      {(readyData) => (
        <>
          {spaceEnabled && <Suspense fallback={null}><DashboardAttendance /></Suspense>}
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
