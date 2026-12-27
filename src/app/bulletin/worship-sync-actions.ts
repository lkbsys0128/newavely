"use server";

import { z } from "zod";
import { canManageBulletin } from "@/lib/bulletin";
import { syncBulletinWorshipDraft, type BulletinSyncResult } from "@/lib/bulletin-worship-sync-server";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { readIndividualAccess } from "@/lib/supabase/individual-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";

const request = z.object({
  date: z.string().refine(isSunday),
  review: z.object({
    token: z.string().regex(/^[a-f0-9]{64}$/),
    choices: z.array(z.tuple([
      z.string().regex(/^(?:sermon|scripture|music|worship-ad-[a-f0-9]{64})$/),
      z.enum(["keep", "replace"]),
    ])).min(1).max(103),
  }).optional(),
}).strict();

export async function syncBulletinFromWorship(input: unknown): Promise<BulletinSyncResult> {
  const parsed = request.safeParse(input);
  if (!parsed.success) return { error: "unavailable" };
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "forbidden" };
    const member = await getRenderMemberRow(supabase, user.id);
    if (member.error || (!canManageBulletin(member.data) &&
      !(await readIndividualAccess(supabase)).includes("bulletin"))) return { error: "forbidden" };
    const { date, review } = parsed.data;
    return syncBulletinWorshipDraft(date, {
      actor: user.id,
      ...(review && { review: { token: review.token, choices: new Map(review.choices) } }),
    });
  } catch {
    return { error: "unavailable" };
  }
}
