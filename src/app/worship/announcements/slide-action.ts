"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { canUseSlidePreview, slideOrigin } from "./slide-access";

const base = z.object({
  date: z.string().refine(isSunday), revision: z.number().int().positive(),
});
const request = z.discriminatedUnion("action", [
  base.extend({ action: z.literal("week") }).strict(),
  base.extend({ action: z.literal("status") }).strict(),
  base.extend({ action: z.literal("start"), choices: z.array(z.number().int().min(1).max(53)).min(1).max(16) }).strict(),
  base.extend({ action: z.literal("download"), id: z.uuid() }).strict(),
]);
export type SlideInput = z.infer<typeof request>;
export type SlideFile = { n: number; label: string; sha: string; bytes: number };
export type SlideJob = {
  id: string; stage: string; count: number; total: number; copy: string | null;
  files: SlideFile[]; created: string;
};
export type SlideResponse = {
  items?: {number:number;label:string;templateNumber:number;flagged:boolean}[];
  templates?: number[]; jobs?: SlideJob[]; job?: SlideJob; urls?: string[];
  error?: "denied" | "changed" | "review" | "failed";
};

export async function slideAction(input: SlideInput): Promise<SlideResponse> {
  const parsed = request.safeParse(input);
  if (!parsed.success || !(await canUseSlidePreview())) return { error: "denied" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "denied" };
    // Only forward this user's token to the pinned Preview. The function revalidates
    // Auth, membership, team, the approval and its revision for every operation.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== user.id) return { error: "denied" };
    const result = await fetch(slideOrigin + "/functions/v1/nw-ads-approved-pv/ui", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
      headers: { "content-type": "application/json", authorization: "Bearer " + session.access_token },
      body: JSON.stringify(parsed.data),
    });
    if (result.ok) return await result.json();
    if ([401,403].includes(result.status)) return { error: "denied" };
    const code = (await result.json()).error;
    return { error: code === "SOURCE" ? "changed" : ["REVIEW","LIMIT"].includes(code) ? "review" : "failed" };
  } catch { return { error: "failed" }; }
}
