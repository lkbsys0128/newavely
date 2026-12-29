"use server";
import { readIndividualAccess } from "@/lib/supabase/individual-access";

import { revalidatePath, updateTag } from "next/cache";
import { bulletinEditionTag } from "@/lib/supabase/cached-public-read";
import { createClient } from "@/lib/supabase/server";
import { bulletinBucket, bulletinImageType, bulletinMaxBytes, canManageBulletin, validBulletinDate } from "@/lib/bulletin";
import { emptyBulletinContent, validBulletinContent } from "@/lib/bulletin-content";
import { allAnnouncementRows, announcementSpreadsheetId, checkAnnouncementLinks, parseAnnouncementCells, type AnnouncementImport } from "@/lib/bulletin-announcements";
import { readGoogleSheetTabCells } from "@/lib/google-sheets";
import { readManagedAnnouncementSnapshot } from "@/lib/supabase/announcement-snapshot";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { upcomingSunday } from "@/lib/sermons";
import { seattleDate } from "@/lib/prayer-meetings";
import { samePrayerListings, prayerName, applyPrayerRoster } from "@/lib/bulletin-prayer-roster";
import { readOpenPrayerDraft } from "@/lib/bulletin-prayer-server";
import { bulletinPrayerRoster } from "./prayer-roster";

export async function deleteBulletin(input: { date: string; version: number }): Promise<{ ok: boolean; error?: "invalid" | "forbidden" | "conflict" | "failed" }> {
  try {
    if (!validBulletinDate(input.date) || !Number.isSafeInteger(input.version) || input.version < 1) return { ok: false, error: "invalid" };
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: "forbidden" };
    const { data: member, error } = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
    if (error || !canManageBulletin(member)) return { ok: false, error: "forbidden" };
    const result = await supabase.rpc("delete_bulletin", { p_date: input.date, p_version: input.version });
    if (result.error) return { ok: false, error: result.error.code === "40001" ? "conflict" : result.error.code === "42501" ? "forbidden" : "failed" };
    updateTag(bulletinEditionTag);
    revalidatePath("/");
    revalidatePath("/bulletin");
    revalidatePath("/calendar");
    return { ok: true };
  } catch { return { ok: false, error: "failed" }; }
}

export async function loadBulletinAnnouncements(date?: string): Promise<{ data?: AnnouncementImport; sheetName?: string; fetchedAt?: string; message: string; awaitingApproval?: boolean }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { message: "로그인이 필요합니다." };
    const { data: member, error } = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
    if (error || (!canManageBulletin(member) && !(await readIndividualAccess(supabase)).includes("sheetSync"))) return { message: "광고 동기화 권한이 필요합니다." };
    if (date && isSunday(date)) {
      const managed = await readManagedAnnouncementSnapshot(date);
      if (managed && !managed.approved) return { awaitingApproval: true, message: "이번 주 광고 확정을 기다리고 있습니다." };
      if (managed?.approved) return { data: managed.parsed, fetchedAt: new Date().toISOString(), message: "확정 광고를 불러왔습니다." };
    }
    // Fixed server-owned spreadsheet and gid; never accept arbitrary sheet URLs from clients.
    const sheet = await readGoogleSheetTabCells(announcementSpreadsheetId, 0);
    let data: AnnouncementImport;
    try { data = parseAnnouncementCells(sheet.cells); }
    catch (error) { return { message: error instanceof Error ? error.message : "광고 형식을 확인해주세요." }; }
    if (allAnnouncementRows(data).some(row => row.url)) {
      try {
        const archive = await readGoogleSheetTabCells(announcementSpreadsheetId, "지난 광고");
        checkAnnouncementLinks(data, archive.cells);
      } catch {
        data.warnings.push("지난 광고와 링크를 대조하지 못했습니다. 링크를 직접 확인해 주세요. / Link history unavailable. Verify links manually.");
      }
    }
    return { data, sheetName: sheet.sheetName, fetchedAt: new Date().toISOString(), message: "광고를 불러왔습니다." };
  } catch {
    return { message: "시트를 읽지 못했습니다. Google 서비스 계정의 뷰어 권한과 서버 설정을 확인한 뒤 다시 시도해주세요." };
  }
}

export async function uploadBulletinAsset(form: FormData): Promise<{ url?: string; message: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { message: "로그인이 필요합니다." };
    const { data: member } = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
    if (!canManageBulletin(member)) return { message: "관리자만 이미지를 올릴 수 있습니다." };
    const file = form.get("image");
    if (!(file instanceof File) || file.size === 0 || file.size > bulletinMaxBytes) return { message: "3MB 이하 JPEG/PNG를 선택해주세요." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = bulletinImageType(bytes);
    if (!type || file.type !== type) return { message: "JPEG/PNG 이미지만 가능합니다." };
    const path = `${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
    const result = await supabase.storage.from("bulletin-assets").upload(path, bytes, { contentType: type, upsert: false });
    if (result.error) return { message: "이미지를 올리지 못했습니다." };
    return { url: `/api/bulletin-image?path=${path}`, message: "이미지를 추가했습니다. 주보를 저장해주세요." };
  } catch { return { message: "이미지를 올리지 못했습니다." }; }
}

export async function saveWebBulletin(input: { title: string; date: string; content: unknown; version: number; publish: boolean }) {
  try {
    if (!input.title.trim() || input.title.length > 120 || !validBulletinDate(input.date) || !validBulletinContent(input.content)
      || !Number.isSafeInteger(input.version) || input.version < 0 || typeof input.publish !== "boolean") return { ok: false, message: "주보 입력값을 확인해주세요." };
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "로그인이 필요합니다." };
    const { data: member } = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
    if (!canManageBulletin(member) && !(await readIndividualAccess(supabase)).includes(input.publish ? "publish" : "bulletin")) return { ok: false, message: "주보 권한을 확인해주세요." };
    // The normal editor never assigns a prayer leader for an open worship week.
    // Verify the submitted edition before the user-scoped RPC rechecks its version.
    const sunday = upcomingSunday(seattleDate());
    if (input.date === sunday || input.date === shiftWeek(sunday, 1)) {
      const snapshot = await readOpenPrayerDraft(input.date);
      if (snapshot) {
        const { draft } = snapshot;
        if ((draft?.version ?? 0) !== input.version) return { ok: false, message: "주보가 변경되었습니다. 다시 열어주세요." };
        let prior = draft?.content;
        if (!prior && (prayerName(input.content, "current") || prayerName(input.content, "next"))) {
          const rotation = await bulletinPrayerRoster();
          if ("error" in rotation) return { ok: false, message: "기도자 순번을 다시 확인해 주세요." };
          prior = applyPrayerRoster(emptyBulletinContent(), input.date, rotation.data);
        }
        if (prior && !samePrayerListings(prior, input.content)) {
          return { ok: false, message: "대표기도자는 예배 준비에서 변경해 주세요." };
        }
      }
    }
    const result = await supabase.rpc("save_web_bulletin", { p_title: input.title, p_date: input.date, p_content: input.content, p_version: input.version, p_publish: input.publish });
    if (result.error) return { ok: false, message: result.error.code === "P0001" ? result.error.message : "저장하지 못했습니다. 연결 및 DB 설정을 확인해주세요." };
    revalidatePath("/bulletin");
    if (input.publish) {
      updateTag(bulletinEditionTag);
      revalidatePath("/");
      revalidatePath("/calendar");
    }
    return { ok: true, message: input.publish ? "주보를 게시했습니다." : "초안을 저장했습니다." };
  } catch { return { ok: false, message: "저장하지 못했습니다. 다시 시도해주세요." }; }
}

export async function publishBulletin(form: FormData): Promise<{ ok: boolean; message: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "로그인이 필요합니다." };
    const { data: member, error } = await supabase.from("members").select("role, status").eq("auth_user_id", user.id).maybeSingle();
    if (error || !canManageBulletin(member)) return { ok: false, message: "등록된 관리자만 주보를 올릴 수 있습니다." };
    const title = String(form.get("title") ?? "").trim();
    const date = String(form.get("date") ?? "");
    const version = Number(form.get("version"));
    const file = form.get("image");
    if (!title || title.length > 120 || !validBulletinDate(date) || !Number.isSafeInteger(version) || version < 0) {
      return { ok: false, message: "제목과 날짜를 확인해주세요." };
    }
    if (!(file instanceof File) || file.size === 0 || file.size > bulletinMaxBytes) return { ok: false, message: "3MB 이하의 JPEG 또는 PNG 파일을 선택해주세요." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = bulletinImageType(bytes);
    if (!type || file.type !== type) return { ok: false, message: "JPEG 또는 PNG 이미지만 올릴 수 있습니다." };
    const path = `${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
    const upload = await supabase.storage.from(bulletinBucket).upload(path, bytes, { contentType: type, upsert: false });
    if (upload.error) return { ok: false, message: "이미지를 올리지 못했습니다. 잠시 후 다시 시도해주세요." };
    const saved = await supabase.rpc("publish_bulletin", { p_title: title, p_date: date, p_path: path, p_version: version });
    if (saved.error) {
      // Remove only this attempt's unpublished upload, never the previous bulletin.
      await supabase.storage.from(bulletinBucket).remove([path]);
      return { ok: false, message: saved.error.code === "P0001" ? saved.error.message : "주보를 저장하지 못했습니다." };
    }
    updateTag(bulletinEditionTag);
    revalidatePath("/");
    revalidatePath("/bulletin");
    revalidatePath("/calendar");
    return { ok: true, message: "주보를 저장했습니다." };
  } catch {
    return { ok: false, message: "연결을 확인한 뒤 다시 시도해주세요." };
  }
}
