import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppPageGate } from "@/components/app-page-gate";
import { DashboardOverview } from "@/components/dashboard";
import { OpenCheckIns } from "@/components/member-space/navigation";
import { buildOperationsOverview, getOperationsPageData } from "@/lib/app-page-data";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { readWeeklyOverview } from "./weekly";

export const dynamic = "force-dynamic";

async function OperationsCheckIns() {
  const viewer = await spaceViewer();
  return typeof viewer === "object" ? <OpenCheckIns actor={viewer} /> : null;
}

export default async function OperationsOverviewPage() {
  const data = await getOperationsPageData();
  if (data.status === "restricted") redirect("/");

  const weekly = data.status === "ready" ? await readWeeklyOverview() : undefined;
  return <AppPageGate data={data}>
    {(ready) => <>
      {spaceEnabled && <Suspense fallback={null}><OperationsCheckIns /></Suspense>}
      <DashboardOverview
        {...buildOperationsOverview(ready)}
        {...{ weekly }}
      />
    </>}
  </AppPageGate>;
}
