"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday, steps } from "@/lib/weekly-worship";
import type { Candidate, DutyView, Slot } from "@/lib/worship-duties";

export async function readDutyRoster(): Promise<Slot[] | null> {
  const { user, supabase } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("worship_duty_roster");
  return !error && Array.isArray(data) ? data : null;
}

export async function searchDutyMembers(name: string): Promise<Candidate[] | null> {
  if (typeof name !== "string" || !name.trim() || name.length > 60) return null;
  const { user, supabase } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("worship_duty_roster", { p_search: name.trim() });
  return !error && Array.isArray(data) ? data : null;
}

const duty = z.object({ task: z.enum(steps), day: z.string().refine(isSunday) });
const change = duty.extend({
  weeks: z.number().int().min(1).max(52), member: z.uuid().nullable(), expected: z.array(z.uuid()).max(52),
}).strict();

export async function setDuty(input: z.input<typeof change>) {
  const parsed = change.safeParse(input);
  if (!parsed.success) return "wwError";
  const { user, supabase } = await getRequestAuth();
  if (!user) return "wwForbidden";
  const { task, day, weeks, member, expected } = parsed.data;
  const { error } = await supabase.rpc("set_worship_duty", {
    p_step: task, p_first: day, p_weeks: weeks, p_member: member, p_expected: expected,
  });
  if (error) return error.code === "40001" ? "wwConflict" : error.code === "42501" ? "wwForbidden" : "wwError";
  revalidatePath("/", "layout");
  return "wwSaved";
}

export async function readDuty(input: z.input<typeof duty>): Promise<DutyView | null> {
  const parsed = duty.strict().safeParse(input);
  if (!parsed.success) return null;
  const { user, supabase } = await getRequestAuth();
  if (!user) return null;
  const { day, task } = parsed.data;
  const { data, error } = await supabase.rpc("read_worship_duty", { p_day: day, p_step: task });
  return !error && data?.day === day && data.task === task ? data : null;
}
