import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { Suspense } from "react";
import { AuthPanel } from "@/components/auth-panel";
import { PublicWeeklyEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await getAppPageData({ page: "dashboard" });
  const edition = <Suspense fallback={<WeeklyEditionLink state="loading" />}><PublicWeeklyEdition /></Suspense>;

  return (
    <AppPageGate data={data} authPanel={<AuthPanel edition={edition} />}>
      {(readyData) => (
        <>
        {edition}
        <DashboardOverview
          user={readyData.user}
          members={readyData.members}
          groups={readyData.groups}
          attendanceEvents={readyData.attendanceEvents}
          memberStatusMessages={readyData.memberStatusMessages}
          dashboardMetrics={readyData.dashboardMetrics}
          globalStats={readyData.globalStats}
        />
        </>
      )}
    </AppPageGate>
  );
}
