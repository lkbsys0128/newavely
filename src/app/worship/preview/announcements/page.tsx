import { WeeklyDemo } from "./weekly-demo";
import { IdeasDemo } from "./ideas-demo";
import { PreviewContext } from "@/components/preview-context";
import { StudioDemo } from "./studio-demo";
import { HomeDemo } from "./home-demo";
import { notFound } from "next/navigation";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { ReviewDemo } from "./review-demo";
import { LabSlideSample } from "../../announcements/lab-slide-sample";

export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{date?:string;role?:string;view?:string;first?:string;teamOnly?:string}>}) {
  if (process.env.NODE_ENV!=="development" && process.env.VERCEL_ENV!=="preview") notFound();
  const {date,role,view,first,teamOnly}=await searchParams;
  if (view === "sample-studio" && process.env.ROLE_LAB_ENABLED !== "true")
    return <main className="main-content"><LabSlideSample day="2027-01-03" /></main>;
  if (view === "png-proof") {
    if (process.env.ROLE_LAB_ENABLED === "true") notFound();
    const { PngProof } = await import("./png-proof");
    return <PngProof />;
  }
  if (view === "video") {
    if (process.env.ROLE_LAB_ENABLED === "true") notFound();
    const { VideoDemo } = await import("./video-demo");
    return <VideoDemo />;
  }
  if (view === "weekly") return <WeeklyDemo />;
  if (view === "ideas") return <IdeasDemo />;
  if (view === "layers") return <StudioDemo key={view} layers />;
  if (view === "studio" || view === "abstract") return <StudioDemo key={view} abstract={view === "abstract"} />;
  if (view === "home" || view === "reader") return <HomeDemo reader={view === "reader"} />;
  const current = first === "1" ? "2027-01-03" : "2026-12-27";
  const day = typeof date === "string" && isSunday(date) && date <= shiftWeek(current, 1) ? date : current;
  const roleView=role==="owner" || role==="pastor" || role==="reader"?role:"editor";
  return <main className="main-content"><PreviewContext worship /><ReviewDemo key={`${day}-${roleView}-${view}`} day={day} current={current} view={roleView} teamOnly={teamOnly === "1"} templateView={view === "templates"}/></main>;
}
