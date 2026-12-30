import { redirect } from "next/navigation";
import { isSunday } from "@/lib/weekly-worship";
import { worshipTeamHomeHref } from "@/lib/worship-workspaces";

export const metadata = { robots: { index: false, follow: false } };

export default async function SongArchivePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  redirect(worshipTeamHomeHref("music", typeof date === "string" && isSunday(date) ? date : undefined));
}
