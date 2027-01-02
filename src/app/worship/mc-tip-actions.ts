"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";

const tip = z.object({ title: z.string().trim().min(1).max(60), body: z.string().trim().min(1).max(500) }).strict();
const revision = z.number().int().positive();
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }).strict(),
  z.object({ action: z.literal("edit"), revision, items: z.array(tip).min(1).max(12) }).strict(),
  z.object({ action: z.literal("request"), revision, index: z.number().int().min(0).max(11).nullable(),
    message: z.string().trim().min(1).max(600) }).strict(),
  z.object({ action: z.literal("resolve"), id: z.uuid() }).strict(),
]);

export type TipCommand = z.input<typeof command>;
export type McTipsData = {
  revision: number;
  items: z.infer<typeof tip>[];
  host: boolean;
  manager: boolean;
  requests: { id: string; sunday: string; author: string | null; topic: string | null; message: string; resolved: boolean }[];
};
type Result = McTipsData | "wwForbidden" | "wwError" | "mcTipConflict" | "mcTipDuplicate" | "mcTipInvalid";

export async function mcTipsAction(day: string, input: TipCommand): Promise<Result> {
  const parsed = command.safeParse(input);
  if (!parsed.success || typeof day !== "string" || !isSunday(day)) return "mcTipInvalid";
  const value = parsed.data;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return "wwForbidden";
    const { data, error } = await supabase.rpc("worship_mc_tips", {
      p_day: day, p_action: value.action,
      ...("revision" in value && { p_revision: value.revision }),
      ...(value.action === "edit" && { p_items: value.items }),
      ...(value.action === "request" && { p_message: value.message, p_index: value.index }),
      ...(value.action === "resolve" && { p_request: value.id }),
    });
    if (error?.code === "42501") return "wwForbidden";
    if (error?.code === "40001") return "mcTipConflict";
    if (error?.code === "23505") return "mcTipDuplicate";
    return error || !data ? "wwError" : data;
  } catch { return "wwError"; }
}
