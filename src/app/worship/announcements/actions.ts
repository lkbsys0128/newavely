"use server";

import { z } from "zod";
import { announcementRow, announcementRows, rowsFromAnnouncementSheet, reviewAnnouncementArchive,
  type AnnouncementTemplate, type WeekAnnouncements, type ArchivedAnnouncement } from "@/lib/announcements";
import { announcementSpreadsheetId } from "@/lib/bulletin-announcements";
import { syncBulletinWorshipDraft } from "@/lib/bulletin-worship-sync-server";
import { readGoogleSheetTabCells } from "@/lib/google-sheets";
import type { MessageKey } from "@/lib/i18n";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { announcements } from "@/lib/worship-sources";

type Result<T> = { data: T; message?: MessageKey } | { error: MessageKey };
const dayParam = z.string().refine(isSunday);
const revision = z.number().int().nonnegative().max(2147483646);
const operation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), day: dayParam, revision, rows: announcementRows }).strict(),
  z.object({ action: z.literal("import"), day: dayParam, revision }).strict(),
  z.object({ action: z.literal("approve"), day: dayParam, revision }).strict(),
]);

function errorKey(code?: string): MessageKey {
  if (code === "42501") return "adsWriteDenied";
  if (code === "40001" || code === "23505") return "adsConflict";
  if (code === "22023") return "adsInvalid";
  return "adsOperationFailed";
}

export async function editWeeklyAnnouncements(input: z.input<typeof operation>): Promise<Result<WeekAnnouncements>> {
  const parsed = operation.safeParse(input);
  if (!parsed.success) return { error: "adsInvalid" };
  const { action, day, revision } = parsed.data;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "adsWriteDenied" };
    let rows = parsed.data.action === "save" ? parsed.data.rows : undefined;
    if (action === "import") {
      const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
      if (error || !data?.editor) return { error: "adsWriteDenied" };
      if (data.revision !== revision) return { error: "adsConflict" };
      if (day !== upcomingSunday(seattleDate())) return { error: "adsSheetFailed" };
      try {
        const sheet = await announcements(day);
        rows = announcementRows.parse(rowsFromAnnouncementSheet(sheet.parsed));
      } catch { return { error: "adsSheetFailed" }; }
    }
    const { data, error } = await supabase.rpc("manage_weekly_announcements", {
      p_day: day, p_expected: revision, p_operation: action === "approve" ? "approve" : "save",
      ...(rows && { p_rows: rows, p_source: action === "import" ? "sheet" : "app" }),
    });
    if (error || !data) return { error: errorKey(error?.code) };
    if (action !== "approve") return { data, message: "adsSaved" };
    // The approval is already committed even when the follow-up sync fails.
    try {
      const synced = await syncBulletinWorshipDraft(day, { actor: user.id });
      return { data, message: "error" in synced || synced.view.adsUnavailable ? "adsApprovalDeferred" : "adsApprovalRecorded" };
    } catch { return { data, message: "adsApprovalDeferred" }; }
  } catch { return { error: "adsOperationFailed" }; }
}

type Templates = { editor: boolean; templates: AnnouncementTemplate[] };

export async function searchAnnouncementTemplates(query = ""): Promise<Result<Templates>> {
  if (typeof query !== "string" || query.length > 120) return { error: "adsInvalid" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "adsWriteDenied" };
    const { data, error } = await supabase.rpc("read_announcement_templates", { p_query: query.trim() });
    return data && !error ? { data } : { error: errorKey(error?.code) };
  } catch { return { error: "adsOperationFailed" }; }
}

export async function readArchivedAnnouncements(): Promise<Result<{ candidates: ArchivedAnnouncement[]; omitted: number }>> {
  const access = await searchAnnouncementTemplates();
  if ("error" in access || !access.data.editor) return { error: "adsWriteDenied" };
  try {
    const sheet = await readGoogleSheetTabCells(announcementSpreadsheetId, "지난 광고", "F");
    return { data: reviewAnnouncementArchive(sheet.cells) };
  } catch { return { error: "adsArchiveFailed" }; }
}

const templateInput = z.object({ row: announcementRow, id: z.uuid().optional(), revision,
  archiveRow: z.number().int().min(2).max(500).optional(), reviewed: z.boolean().optional() }).strict();

export async function saveAnnouncementTemplate(input: z.input<typeof templateInput>): Promise<Result<string>> {
  const parsed = templateInput.safeParse(input);
  if (!parsed.success || (parsed.data.archiveRow && !parsed.data.reviewed)) return { error: "adsInvalid" };
  const { row, id, revision, archiveRow, reviewed } = parsed.data;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "adsWriteDenied" };
    const { data, error } = await supabase.rpc("save_announcement_template", {
      p_row: row, p_id: id ?? null, p_expected: revision, p_archive_row: archiveRow ?? null, p_reviewed: reviewed ?? false,
    });
    return typeof data === "string" && !error ? { data, message: "adsSaved" } : { error: errorKey(error?.code) };
  } catch { return { error: "adsOperationFailed" }; }
}
