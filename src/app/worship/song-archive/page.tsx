import { redirect } from "next/navigation";
import { isSunday } from "@/lib/weekly-worship";
import { readWorshipSongArchive } from "./actions";
import { SongArchive } from "./song-archive";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function SongArchivePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const result = await readWorshipSongArchive();
  if ("forbidden" in result) redirect("/");
  return <main className="main-content">
    <SongArchive archive={"versions" in result ? result : undefined} day={typeof date === "string" && isSunday(date) ? date : undefined} />
  </main>;
}
