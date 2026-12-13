import "server-only";
import { createClient } from "./supabase/server";
import { publicBulletinCalendarSource } from "./community-calendar";

export async function readPublicBulletinCalendar() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_bulletin");
    if (error) return { source: null, unavailable: true };
    return { source: publicBulletinCalendarSource(data), unavailable: false };
  } catch { return { source: null, unavailable: true }; }
}
