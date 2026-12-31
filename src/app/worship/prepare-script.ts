"use server";

import { announcementImport, announcementRows } from "@/lib/announcements";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { adsConfirmed, canPrepareScript, scriptRows, scriptSource, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields } from "@/lib/worship-mc";
import { announcements } from "@/lib/worship-sources";
import type { Week } from "@/lib/weekly-worship";

// Only a private, deterministic reading. Never feed a pending roster into
// an external generator, the approved snapshot, or a publication action.
export async function preparePendingScript(day: string, source: string, previous: string) {
  if (day !== upcomingSunday(seattleDate()) || typeof previous !== "string" || previous.length > 30000)
    return { error: "wwError" } as const;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" } as const;
    async function current(): Promise<Week | undefined> {
      const { data, error } = await supabase.rpc("worship_week", { p_day: day });
      if (!error && data?.day === day && canPrepareScript(data) && !adsConfirmed(data) &&
          scriptSource(data) === source) return data;
    }
    const week = await current();
    if (!week) return { error: "wwChanged" } as const;
    let rows: Notice[];
    if (week.materials?.managedAds) {
      const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
      if (error || data?.day !== day || data.approved !== false || !(data.revision > 0))
        return { error: "wwChanged" } as const;
      rows = scriptRows(announcementImport(announcementRows.parse(data.rows)).sections);
    } else {
      const sheet = await announcements(day);
      if (sheet.digest !== week.materials?.digest) return { error: "wwSheetChanged" } as const;
      rows = sheet.rows;
    }
    const latest = await current();
    if (!latest || latest.tasks.script?.revision !== week.tasks.script?.revision)
      return { error: "wwChanged" } as const;
    if (!rows.some(row => row.phase === "start")) return { error: "wwNoOpening" } as const;
    const result = draftFromAnnouncements(rows, { ...hostFields(day, latest.sermonInfo), source }, "all", previous, false);
    if (!result.text || result.text.length > 30000) return { error: "wwScriptLimit" } as const;
    return result;
  } catch { return { error: "wwError" } as const; }
}
