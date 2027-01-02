import { notFound } from "next/navigation";
import { PraiseReader } from "../../../praise/reader";
import { shiftWeek } from "@/lib/weekly-worship";
import { PreviewContext } from "@/components/preview-context";

export default async function PraiseSample({ searchParams }: { searchParams: Promise<{date?: string; before?: string; song?: string}> }) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const params = await searchParams;
  const current = "2027-01-03";
  const titles = ["새벽을 여는 노래", "우리의 발걸음", "함께 걷는 길", "주 안에서", "은혜의 길"];
  const filter = titles.find(title=>title===params.song) ?? "";
  const songs = (week: number) => Array.from({length:4},(_,i)=>titles[(week+i)%titles.length]);
  const weeks = Array.from({length: 16}, (_,i) => ({ day: shiftWeek(current,-i), count: 4, first: titles[i%titles.length] }));
  const index = Math.max(0,weeks.findIndex(week => week.day === params.date));
  const cursor = weeks.find(week => week.day === params.before)?.day ?? null;
  const day = weeks[index].day;
  const selected = { day, version: 1, edition: "sample", listId: "PLPreview00001",
    tracks: Array.from({length: 4}, (_,i) => ({ title: (i===3 ? "설교 후 찬양: " : "") + titles[(index+i)%titles.length],
      videoId: i===2 ? "" : "Preview000" + i, artist: i===2 ? "뉴웨이브" : undefined })) };
  return <main className="main-content"><PreviewContext worship />
    <PraiseReader filter={filter} day={day} current={current} sample cursor={cursor}
      archive={{ selected, weeks: weeks.filter((week,i) => (!filter || songs(i).includes(filter)) && (!cursor || week.day < cursor)).slice(0,13) }} />
  </main>;
}
