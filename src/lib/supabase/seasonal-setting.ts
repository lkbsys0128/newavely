import "server-only";
import { hasSupabaseEnv } from "./env";
import { defaultSeasonalSetting, parseSeasonalSetting } from "@/lib/seasonal-setting";
import { cachedPublicRead, seasonalSettingTag } from "./cached-public-read";

const readSetting = cachedPublicRead(seasonalSettingTag, async supabase => {
  const { data, error } = await supabase.rpc("get_seasonal_setting");
  const setting = parseSeasonalSetting(data);
  if (error || !setting) throw new Error("Seasonal setting unavailable");
  return setting;
});

export async function getSeasonalSetting() {
  if (!hasSupabaseEnv()) return defaultSeasonalSetting;
  try {
    return await readSetting();
  } catch { return defaultSeasonalSetting; }
}
