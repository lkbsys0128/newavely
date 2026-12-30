"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { History, YearState } from "@/lib/group-years";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const expected = z.object({ year: z.number().int(), revision: z.uuid(), basis: z.string().length(32) });
const rows = z.array(z.object({ id: z.uuid(), group: z.string().max(60), duty: z.enum(["member","staff","assistant","hold"]) }).strict()).max(1500);
const operation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restore"), archive: z.uuid(), revision: z.uuid(), confirm: z.string().regex(/^\d{4}$/) }).strict(),
  expected.extend({ action: z.literal("save"), names: z.array(z.string().min(1).max(60)).max(100), rows }).strict(),
  expected.extend({ action: z.literal("revise"), confirm: z.string().regex(/^\d{4}$/), rows,
    groups: z.array(z.object({ id: z.uuid().nullable(), name: z.string().min(1).max(60) }).strict()).min(1).max(100) }).strict(),
  expected.extend({ action: z.literal("activate"), confirm: z.string().length(4) }).strict(),
]);

export async function manageYear(input: z.input<typeof operation>): Promise<YearState | "stale" | "denied" | "error"> {
  const request = operation.safeParse(input);
  if (!request.success) return "error";
  const args = request.data;
  const { supabase, user } = await getRequestAuth();
  if (!user) return "denied";
  const { data, error } = args.action === "restore"
    ? await supabase.rpc("restore_group_year", { p_archive: args.archive, p_revision: args.revision, p_confirm: args.confirm })
    : args.action === "revise" ? await supabase.rpc("revise_group_year", {
      p_year: args.year, p_revision: args.revision, p_basis: args.basis, p_confirm: args.confirm,
      p_groups: args.groups, p_rows: args.rows,
    }) : await supabase.rpc("manage_group_year", {
      p_year: args.year, p_revision: args.revision, p_basis: args.basis, p_operation: args.action,
      ...(args.action === "save" ? { p_rows: args.rows, p_names: args.names } : { p_confirm: args.confirm }),
    });
  if (error?.code === "40001") return "stale";
  if (error?.code === "42501") return "denied";
  if (error || !data) return "error";
  if (args.action !== "save") revalidatePath("/", "layout");
  return data;
}

export async function loadHistory(id: string): Promise<History | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("read_group_year", { p_archive: id });
  return error ? null : data;
}
