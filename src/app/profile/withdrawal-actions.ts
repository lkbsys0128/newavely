"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const withdrawalActionSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("request") }),
  z.object({ operation: z.enum(["cancel", "approve", "decline"]), requestId: z.string().uuid() }),
]);

export type WithdrawalActionState = { error?: MessageKey };

export async function submitAccountWithdrawal(_state: WithdrawalActionState, form: FormData): Promise<WithdrawalActionState> {
  const parsed = withdrawalActionSchema.safeParse({
    operation: form.get("operation"),
    requestId: form.get("requestId") ?? undefined,
  });
  if (!parsed.success) return { error: "withdrawalFailed" };

  const { supabase, user } = await getRequestAuth();
  if (!user) return { error: "withdrawalDenied" };

  const { operation } = parsed.data;
  const { error } = await supabase.rpc("account_withdrawal", {
    p_operation: operation,
    p_request_id: "requestId" in parsed.data ? parsed.data.requestId : null,
  });
  if (error?.code === "42501") return { error: "withdrawalDenied" };
  if (error?.code === "40001") return { error: "withdrawalStale" };
  if (error) return { error: "withdrawalFailed" };

  if (operation === "approve") revalidatePath("/", "layout");
  else {
    revalidatePath("/profile");
    revalidatePath("/permissions");
  }
  return {};
}
