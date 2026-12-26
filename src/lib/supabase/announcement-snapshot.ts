import "server-only";
import { announcementImport, announcementRows } from "@/lib/announcements";
import { scriptRows } from "@/lib/worship-materials";
import { createServiceRoleClient } from "./service-role";

export async function readManagedAnnouncementSnapshot(day: string) {
  const db = createServiceRoleClient();
  const { data, error } = await db.rpc("read_managed_announcement_snapshot", { p_day: day });
  // Supports deploying the app before the migration. All other lookup errors
  // fail closed so a managed week cannot silently fall back to the sheet.
  if (error?.code === "PGRST202" || error?.code === "42883") return null;
  if (error) throw new Error("announcement_snapshot_unavailable");
  if (!data) return null;
  const rows = announcementRows.safeParse(data.rows);
  if (typeof data.digest !== "string" || !/^[0-9a-f]{64}$/.test(data.digest) || !rows.success) {
    return { approved: false } as const;
  }
  const parsed = announcementImport(rows.data);
  return { approved: true, digest: data.digest as string, parsed, rows: scriptRows(parsed.sections) } as const;
}
