"use server";

import { z } from "zod";
import { graduationMonth, graduationMonthData, type GraduationMonthData } from "@/lib/new-family-graduates";
import { getRequestAuth } from "@/lib/supabase/request-auth";

type Result = { data: GraduationMonthData } | { error: "denied" | "conflict" | "invalid" | "unavailable" };
const saveInput = z.object({
  month: graduationMonth, revision: z.number().int().nonnegative().max(2147483646),
  ids: z.array(z.uuid()).max(100).refine(ids => new Set(ids).size === ids.length),
}).strict();

async function graduationRequest(month: string, save?: z.infer<typeof saveInput>): Promise<Result> {
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "denied" };
    const { data, error } = save
      ? await supabase.rpc("save_new_family_graduation_month", { p_month: month + "-01", p_expected: save.revision, p_ids: save.ids })
      : await supabase.rpc("read_new_family_graduation_month", { p_month: month + "-01" });
    if (error) return { error: error.code === "42501" ? "denied"
      : error.code === "40001" || error.code === "23505" ? "conflict"
      : error.code === "22023" ? "invalid" : "unavailable" };
    const parsed = graduationMonthData.safeParse(data);
    return parsed.success && parsed.data.month === month ? { data: parsed.data } : { error: "unavailable" };
  } catch { return { error: "unavailable" }; }
}

export async function readGraduationMonth(month: string): Promise<Result> {
  if (!graduationMonth.safeParse(month).success) return { error: "invalid" };
  return graduationRequest(month);
}

export async function saveGraduationMonth(input: z.input<typeof saveInput>): Promise<Result> {
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  return graduationRequest(parsed.data.month, parsed.data);
}
