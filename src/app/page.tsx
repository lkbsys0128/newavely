import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview, MemberDashboardNotes } from "@/components/dashboard";
import { getHomePageData } from "@/lib/app-page-data";
import { Suspense } from "react";
import { GuestCover, HomePrivacyLink, OpenCheckIns } from "@/components/member-space/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { PublicWeeklyEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";

export const dynamic = "force-dynamic";

async function DashboardAttendance() {
  const viewer = await spaceViewer();
  return typeof viewer === "object" ? <OpenCheckIns actor={viewer} /> : null;
}

export default async function HomePage() {
  const data = await getHomePageData();
  const attendance = spaceEnabled && <Suspense fallback={null}><DashboardAttendance /></Suspense>;
  if (data.status === "member-home") {
    return (
      <main className="main-content management-content">
        {attendance}
        <MemberDashboardNotes messages={data.memberStatusMessages} />
        <HomePrivacyLink />
      </main>
    );
  }
  const edition = <Suspense fallback={<WeeklyEditionLink state="loading" />}><PublicWeeklyEdition /></Suspense>;

  return (
    <AppPageGate data={data} authPanel={<GuestCover edition={edition} />}>
      {(readyData) => (
        <>
          {attendance}
          <DashboardOverview
            user={readyData.user}
            members={readyData.members}
            groups={readyData.groups}
            attendanceEvents={readyData.attendanceEvents}
            memberStatusMessages={readyData.memberStatusMessages}
            dashboardMetrics={readyData.dashboardMetrics}
            globalStats={readyData.globalStats}
          />
          <HomePrivacyLink />
        </>
      )}
    </AppPageGate>
  );
}
