"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { canUseSlidePreview, slideTarget } from "./slide-access";
import { queueWorkerConfig } from "./slide-queue-worker";
import { start } from "workflow/api";
import { finishApprovedSlideDelivery } from "@/workflows/approved-slide-delivery";

const base = z.object({
  date: z.string().refine(isSunday), revision: z.number().int().positive(),
});
const single = z.number().int().min(1).max(16);
const request = z.discriminatedUnion("action", [
  base.extend({ action: z.literal("board") }).strict(),
  base.extend({ action: z.literal("catalog"), parent:z.uuid().nullable() }).strict(),
  base.extend({ action:z.literal("history"), parent:z.uuid(), single }).strict(),
  base.extend({ action:z.literal("compare"), parent:z.uuid(), single, source:z.uuid() }).strict(),
  base.extend({ action:z.literal("restore"), parent:z.uuid(), single, source:z.uuid() }).strict(),
  base.extend({ action: z.literal("tick") }).strict(),
  base.extend({ action: z.literal("submit"), parent:z.uuid().nullable(),
    intent:z.enum(["start","change","retry","render"]), single:single.optional(),
    choices:z.array(z.number().int().min(1).max(53)).min(1).max(16) }).strict(),
  base.extend({ action: z.literal("files"), parent:z.uuid(), single:single.optional() }).strict(),
]);
export type SlideInput = z.infer<typeof request>;
export type SlideResponse = {
  id?: string|null; stage?: "empty"|"stored"|"failed"|"active"|"uncertain"|"expired";
  items?: {number:number;label:string;templateNumber:number;flagged:boolean;symbols?:string}[];
  archived?:boolean; previewInitialSingle?:boolean; restored?:number; previous?:string;
  versions?:{id:string;page:number;created:string;current:boolean;same:boolean;occupied:boolean}[];
  thumbs?:Record<string,string>; ranked?:import("./design-match").Suggestion[][];
  templates?: Record<string,string>; files?: import("./slide-batch").SlideAsset[];
  working?: number[]; proofs?:Record<string,string>; urls?:string[];
  error?: "denied" | "changed" | "review" | "failed" | "limit";
};

export async function slideAction(input: SlideInput): Promise<SlideResponse> {
  const parsed = request.safeParse(input);
  const target = slideTarget();
  if (!target || !target.lane || !parsed.success || !(await canUseSlidePreview())) return { error: "denied" };
  if (target.fn === "nw-ads-v1-archive-read" && (parsed.data.date !== "2026-12-27" ||
      parsed.data.revision !== 2 || !["board","history","compare","files"].includes(parsed.data.action))) return { error:"denied" };
  const queue = target.transport === "queue";
  const lane = target.lane;
  if (queue && (lane !== "preview" && lane !== "production")) return { error:"denied" };
  if (queue && parsed.data.action === "submit" && !queueWorkerConfig(lane as "preview"|"production")) return { error:"failed" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "denied" };
    // Only forward this user's token to the pinned project. The function revalidates
    // Auth, membership, team, the approval and its revision for every operation.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== user.id) return { error: "denied" };
    const result = await fetch(target.origin + "/functions/v1/" + target.fn + "/ui", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
      headers: { "x-nw-slides-lane": target.lane, "x-nw-slides-transport":target.transport, "content-type": "application/json", authorization: "Bearer " + session.access_token },
      body: JSON.stringify(parsed.data),
    });
    if (result.ok) {
      const payload:SlideResponse = await result.json();
      if(queue && parsed.data.action==="submit"){
        if(result.status!==202||payload.stage!=="active"||!z.uuidv4().safeParse(payload.id).success||!payload.id)return {error:"failed"};
        // No mail was sent by submit. A start failure is not retried, and the
        // exact queued job remains visible for operator reconciliation.
        await start(finishApprovedSlideDelivery,[lane as "preview"|"production",payload.id]);
      }
      return {...payload, archived:target.fn === "nw-ads-v1-archive-read"};
    }
    if ([401,403].includes(result.status)) return { error: "denied" };
    const code = (await result.json()).error;
    return { error: code === "SOURCE" ? "changed" : code==="LIMIT" ? "limit" : code==="REVIEW" ? "review" : "failed" };
  } catch { return { error: "failed" }; }
}
