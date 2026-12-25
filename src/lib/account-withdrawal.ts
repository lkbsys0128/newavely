import { z } from "zod";

export const withdrawalRequestSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "cancelled", "approved", "declined"]),
  created_at: z.string(),
});

export const withdrawalQueueSchema = z.array(z.object({
  id: z.string().uuid(),
  name: z.string(),
  created_at: z.string(),
}));

export type WithdrawalRequest = z.infer<typeof withdrawalRequestSchema>;
export type WithdrawalQueueItem = z.infer<typeof withdrawalQueueSchema>[number];
