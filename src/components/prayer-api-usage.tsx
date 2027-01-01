import { createClient } from "@/lib/supabase/server";
import { PrayerApiUsageView, type UsageReport } from "./prayer-api-usage-view";

export { PrayerApiUsageView };

export async function PrayerApiUsage() {
  let report: UsageReport | null = null;
  try {
    const client = await createClient();
    const { data, error } = await client.rpc("get_prayer_api_usage");
    if (!error) report = data as UsageReport;
  } catch { /* Accounting availability must not block public prayer content. */ }
  return <PrayerApiUsageView report={report} />;
}
