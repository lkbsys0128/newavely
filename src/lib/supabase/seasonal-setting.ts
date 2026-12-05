import "server-only";
import { createClient } from "./server";
import { hasSupabaseEnv } from "./env";
import { defaultSeasonalSetting, parseSeasonalSetting } from "@/lib/seasonal-setting";

export async function getSeasonalSetting() {
  if (!hasSupabaseEnv()) return defaultSeasonalSetting;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_seasonal_setting");
    if (error) return defaultSeasonalSetting;
    return parseSeasonalSetting(data) ?? defaultSeasonalSetting;
  } catch { return defaultSeasonalSetting; }
}
