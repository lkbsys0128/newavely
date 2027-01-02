import { z } from "zod";

const item = z.number().int().min(0).max(149);
const coordinate = z.number().int().min(0).max(1000);
const spot = z.tuple([item, z.number().int().min(0).max(4), coordinate, coordinate, z.boolean()]);
const stamp = { revision: z.number().int().nonnegative(), day: z.iso.date() };
export const clayCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("claim"), item, ...stamp }),
  z.strictObject({ action: z.literal("save"), layout: z.array(spot).max(150), ...stamp }),
  z.strictObject({ action: z.literal("restore"), ...stamp }),
]);
export type Spot = z.infer<typeof spot>;
export type Room = {
  day: string; revision: number; owned: number[]; layout: Spot[];
  eligible: boolean; claimed: boolean; canRestore: boolean; restores: number;
};
export type Edit = { action: "claim"; item: number } | { action: "save"; layout: Spot[] } | { action: "restore" };
