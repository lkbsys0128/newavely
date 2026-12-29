import "server-only";
import type { BulletinSyncSnapshot } from "./bulletin-worship-sync-server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

// Call after verifying bulletin permissions. Only the selected open Sunday is read.
// Never return the draft to a client or use this client for the write.
export async function readOpenPrayerDraft(day: string) {
  const { data, error } = await createServiceRoleClient().rpc("read_bulletin_worship_sync", { p_day: day });
  if (error || (data && data.draft === undefined)) throw new Error("bulletin_read_failed");
  return data ? { draft: (data as BulletinSyncSnapshot).draft } : null;
}
