import { redirect } from "next/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { worshipTeamHomeHref } from "@/lib/worship-workspaces";

export const metadata = { robots: { index: false, follow: false } };

export default async function SongArchivePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { user } = await getRequestAuth();
  if (!user) redirect("/");
  const { date } = await searchParams;
  redirect(worshipTeamHomeHref("music", typeof date === "string" && isSunday(date) ? date : undefined) + "#worship-music-heading");
}
