import { notFound } from "next/navigation";
import { WeekPreview } from "./week-preview";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function WeekPreviewPage({ searchParams }: {
  searchParams: Promise<{ day?: string | string[]; view?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const { day, view } = await searchParams;
  if ((view === "room" || view === "room-scale" || view === "room-card" || view === "room-profile" || view === "room-hd" || view === "room-hd-all") && process.env.ROLE_LAB_ENABLED !== "true") {
    const { SampleRoom } = await import("@/components/clay/collection");
    return <SampleRoom compare={view !== "room"} previewCard={view === "room-card"} profile={view === "room-profile"} quality={view === "room-hd"} stress={view === "room-hd-all"} />;
  }
  const index = typeof day === "string" ? ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(day) : -1;
  return <WeekPreview initialDay={index < 0 ? 4 : index} prayerDemo={view === "prayer"} treeDemo={view === "tree"} giftDemo={view === "gifts"} />;
}
