"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { upcomingSunday } from "@/lib/sermons";
import { seattleDate } from "@/lib/prayer-meetings";
import { adsConfirmed, canDraftFromSheet } from "@/lib/worship-materials";
import { announcements, effectiveAnnouncements } from "@/lib/worship-sources";
import { rosterSuggestions, type RosterCandidate } from "@/lib/worship-rosters";
import type { MessageKey } from "@/lib/i18n";

export async function readClosingNames(day: string, digest: string, basis: string):
  Promise<{candidates: RosterCandidate[]} | {error: MessageKey}> {
  if (day !== upcomingSunday(seattleDate()) || !digest || !basis) return { error: "wwCheckAds" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    async function allowed() {
      const { data, error } = await supabase.rpc("worship_week", { p_day: day });
      if (error || !data || !canDraftFromSheet(data) || !adsConfirmed(data) ||
          data.materials.digest !== digest || data.basis.script !== basis) return null;
      return { managed: Boolean(data.materials.managedAds) };
    }
    const initial = await allowed();
    if (!initial) return { error: "wwCheckAds" };
    const sheet = initial.managed ? await effectiveAnnouncements(day) : await announcements(day);
    if (sheet.digest !== digest || (await allowed())?.managed !== initial.managed) return { error: "wwSheetChanged" };
    return { candidates: rosterSuggestions(sheet.rows) };
  } catch {
    return { error: "wwError" };
  }
}
