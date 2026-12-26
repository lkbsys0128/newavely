import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview } from "@/components/dashboard";
import { DashboardBirthdays, type DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { OpenCheckIns } from "@/components/member-space/navigation";
import { getOperationsPageData } from "@/lib/app-page-data";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

async function OperationsCheckIns() {
  const viewer = await spaceViewer();
  return typeof viewer === "object" ? <OpenCheckIns actor={viewer} /> : null;
}

async function OperationsBirthdays() {
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("get_dashboard_birthdays");
  return error || !data ? null : <DashboardBirthdays data={data as DashboardBirthdayList} />;
}

export default async function OperationsOverviewPage() {
  const data = await getOperationsPageData();
  if (data.status === "restricted") redirect("/");

  return <AppPageGate data={data}>
    {(ready) => <>
      {spaceEnabled && <Suspense fallback={null}><OperationsCheckIns /></Suspense>}
      <DashboardOverview
        user={ready.user}
        members={ready.members}
        groups={ready.groups}
        attendanceEvents={ready.attendanceEvents}
        memberStatusMessages={ready.memberStatusMessages}
        dashboardMetrics={ready.dashboardMetrics}
        globalStats={ready.globalStats}
        birthdays={<Suspense fallback={null}><OperationsBirthdays /></Suspense>}
      />
    </>}
  </AppPageGate>;
}
