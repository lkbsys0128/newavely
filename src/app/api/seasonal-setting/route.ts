import { getSeasonalSetting } from "@/lib/supabase/seasonal-setting";

export const dynamic = "force-dynamic";
export async function GET() {
  const setting = await getSeasonalSetting();
  return Response.json(setting, {
    status: setting.ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
