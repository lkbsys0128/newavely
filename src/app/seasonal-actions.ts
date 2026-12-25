"use server";

import { revalidatePath, updateTag } from "next/cache";
import { seasonalSettingTag } from "@/lib/supabase/cached-public-read";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isRegisteredMember } from "@/lib/registration-access";
import { parseSeasonalSetting } from "@/lib/seasonal-setting";

export async function saveSeasonalSetting(preference: string, version: number) {
  if (!["auto", "on", "off"].includes(preference) || !Number.isSafeInteger(version) || version < 1)
    return { error: "seasonalSaveError" as const };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "seasonalForbidden" as const };
    const { data: member, error: memberError } = await supabase.from("members")
      .select("role,status").eq("auth_user_id", user.id).maybeSingle();
    if (memberError || !isRegisteredMember(member) || member?.role !== "owner")
      return { error: "seasonalForbidden" as const };
    const { data, error } = await supabase.rpc("save_seasonal_setting", { p_preference: preference, p_version: version });
    if (error) return { error: error.code === "40001" ? "seasonalConflict" as const : "seasonalSaveError" as const };
    updateTag(seasonalSettingTag);
    const setting = parseSeasonalSetting(data);
    if (!setting) return { error: "seasonalSaveError" as const };
    revalidatePath("/", "layout");
    return { setting };
  } catch { return { error: "seasonalSaveError" as const }; }
}
