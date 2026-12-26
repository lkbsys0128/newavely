import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview, MemberDashboardNotes } from "@/components/dashboard";
import { DashboardBirthdays, type DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { getHomePageData } from "@/lib/app-page-data";
import { measureServerWork } from "@/lib/server-performance";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { Suspense } from "react";
import { GuestCover, OpenCheckIns } from "@/components/member-space/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { PublicWeeklyEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";

export const dynamic = "force-dynamic";

async function DashboardAttendance() {
  const viewer = await spaceViewer();
  return typeof viewer === "object" ? <OpenCheckIns actor={viewer} /> : null;
}

async function BirthdaySection() {
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await measureServerWork("query.dashboard-birthdays", () => supabase.rpc("get_dashboard_birthdays"));
  return error || !data ? null : <DashboardBirthdays data={data as DashboardBirthdayList} />;
}

export default async function HomePage() {
  const data = await getHomePageData();
  const attendance = spaceEnabled && <Suspense fallback={null}><DashboardAttendance /></Suspense>;
  const birthdays = <Suspense fallback={null}><BirthdaySection /></Suspense>;
  if (data.status === "member-home") {
    return (
      <main className="main-content management-content">
        {attendance}
        <MemberDashboardNotes messages={data.memberStatusMessages} birthdays={birthdays} />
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
            birthdays={birthdays}
          />
        </>
      )}
    </AppPageGate>
  );
}
