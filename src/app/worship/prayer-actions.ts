"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { emptyBulletinContent, isPrayerRow, validBulletinContent } from "@/lib/bulletin-content";
import { prayerName, setPrayerName } from "@/lib/bulletin-prayer-roster";
import type { BulletinSyncSnapshot } from "@/lib/bulletin-worship-sync-server";
import type { MessageKey } from "@/lib/i18n";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { revalidatePublicBulletin } from "../../lib/supabase/revalidate-public-bulletin";
import { canManageBulletin } from "@/lib/bulletin";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { readIndividualAccess } from "@/lib/supabase/individual-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readOpenPrayerDraft } from "@/lib/bulletin-prayer-server";
import { isSunday, shiftWeek, type Week } from "@/lib/weekly-worship";
import type { CueSources } from "@/lib/worship-cue";

export type PrayerAssignment = { name: string; rotation: string };

// Use the cue's own visibility rules. No sheet lookups or full rotation on the client.
export async function readPrepPrayer(day: string): Promise<PrayerAssignment | null> {
  if (typeof day !== "string" || !isSunday(day)) return null;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("read_worship_cue", { p_day: day });
    if (error || data?.day !== day) return null;
    const cue: CueSources = data;
    const prayers = cue.order?.filter(isPrayerRow);
    return { name: prayers?.length === 1 ? prayers[0].person ?? "" : "", rotation: cue.prayer ?? "" };
  } catch { return null; }
}

const person = z.string().trim().max(120).refine(value => !/[,\p{Cc}]/u.test(value));
const assignment = z.object({
  day: z.string().refine(isSunday),
  basis: z.string().regex(/^[a-f0-9]{32}$/),
  name: person,
  next: person.optional(),
  publish: z.boolean(),
}).strict();

async function loadPrepIssue(day: string, basis: string, publish: boolean): Promise<
  { error: MessageKey } | { supabase: Awaited<ReturnType<typeof getRequestAuth>>["supabase"];
    content: ReturnType<typeof emptyBulletinContent>; draft: BulletinSyncSnapshot["draft"] }
> {
  const current = upcomingSunday(seattleDate());
  if (day < current) return { error: "wwPast" };
  if (day > shiftWeek(current, 1)) return { error: "wwLocked" };
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const member = await readCurrentMemberRow(supabase, user.id);
    if (member.error || !member.data) return { error: "wwForbidden" };
    if (!canManageBulletin(member.data)) {
      const access = await readIndividualAccess(supabase);
      if (!access.includes("bulletin") || (publish && !access.includes("publish"))) {
        return { error: "worshipSyncForbidden" };
      }
    }

    // Read only this open Sunday. Never use a privileged client to write or send the snapshot to the browser.
    const read = await readOpenPrayerDraft(day);
    if (!read) return { error: "wwLocked" };
    const { draft } = read;
    // Check the board AFTER the snapshot. Its basis includes the bulletin version.
    // save_web_bulletin checks the version again under the write lock.
    const result = await supabase.rpc("worship_week", { p_day: day });
    const week: Week | null = result.data;
    if (result.error?.message === "week_locked") return { error: "wwLocked" };
    if (result.error || week?.day !== day || !week.canBulletin) return { error: "wwForbidden" };
    if (day > current && !week.nextOpen) return { error: "wwLocked" };
    if (week.basis?.bulletin !== basis) return { error: "wwConflict" };
    // 'published' means both content AND title match the published copy (or there is no draft).
    if (draft?.imageOnly) return { error: "worshipSyncImage" };
    if (publish && (week.bulletin !== "published" || !draft?.content)) return { error: "wwConflict" };
    if (draft && !validBulletinContent(draft.content)) return { error: "prepPrayerReview" };
    const content = draft?.content ?? emptyBulletinContent(day);
    return { content, draft, supabase };
  } catch { return { error: "wwError" }; }
}

// The extra listing is part of this edition, not an assignment for a different Sunday.
export async function readPrepNext(day: string, basis: string) {
  if (!assignment.pick({ day: true, basis: true }).safeParse({ day, basis }).success) return null;
  const issue = await loadPrepIssue(day, basis, false);
  return "error" in issue ? null : prayerName(issue.content, "next");
}

export async function savePrepPrayer(input: z.input<typeof assignment>): Promise<
  { error: MessageKey } | { saved: true }
> {
  const parsed = assignment.safeParse(input);
  if (!parsed.success) return { error: "prepPrayerInvalid" };
  const { day, name, basis, publish } = parsed.data;
  const issue = await loadPrepIssue(day, basis, publish);
  if ("error" in issue) return issue;
  const { content, draft, supabase } = issue;
  const { next } = parsed.data;
  try {
    const order = content.sections[0];
    if (!order.visible || order.rows.filter(isPrayerRow).length > 1) return { error: "prepPrayerReview" };
    if (!name && !prayerName(content, "current") && !next) return { error: "prepPrayerInvalid" };
    setPrayerName(content, "current", name);
    if (next !== undefined) {
      setPrayerName(content, "next", next);
      if (prayerName(content, "next") !== next) return { error: "prepPrayerReview" };
    }
    if (prayerName(content, "current") !== name || !validBulletinContent(content)) return { error: "prepPrayerReview" };

    const write = await supabase.rpc("save_web_bulletin", {
      p_date: day, p_version: draft?.version ?? 0, p_title: draft?.title ?? "뉴웨이브 주일 주보",
      p_content: content, p_publish: publish,
    });
    if (write.error) {
      if (write.error.code === "40001" || write.error.message.includes("주보가 변경")) return { error: "wwConflict" };
      return { error: write.error.message === "access_denied" ? "worshipSyncForbidden" : "wwError" };
    }
    revalidatePath("/bulletin");
    revalidatePath("/worship/cue");
    if (publish) {
      revalidatePublicBulletin();
      revalidatePath("/");
      revalidatePath("/calendar");
    }
    return { saved: true };
  } catch { return { error: "wwError" }; }
}
