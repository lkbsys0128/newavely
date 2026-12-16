"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday, states, steps, type Week } from "@/lib/weekly-worship";

const request = z.object({
  day: z.string().refine(isSunday),
  update: z.object({
    key: z.enum(steps), revision: z.number().int().nonnegative(),
    state: z.enum(states), assignee: z.string().trim().max(60), note: z.string().trim().max(500),
  }).strict().optional(),
}).strict();

export async function worshipAction(input: z.input<typeof request>): Promise<
  {week: Week} | {error: "wwForbidden" | "wwConflict" | "wwError"}> {
  const parsed = request.safeParse(input);
  if (!parsed.success) return {error:"wwError"};
  const {day, update} = parsed.data;
  try {
    const {supabase, user} = await getRequestAuth();
    if (!user) return {error:"wwForbidden"};
    const {data, error} = await supabase.rpc("worship_week", {
      p_day: day,
      ...(update && {p_step:update.key, p_revision:update.revision, p_state:update.state,
        p_assignee:update.assignee, p_note:update.note}),
    });
    if (error || !data) return {error: error?.code==="42501" ? "wwForbidden" : error?.message==="changed" ? "wwConflict" : "wwError"};
    return {week:data};
  } catch { return {error:"wwError"}; }
}
