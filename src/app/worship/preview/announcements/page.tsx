import { notFound } from "next/navigation";
import { isSunday } from "@/lib/weekly-worship";
import { ReviewDemo } from "./review-demo";

export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{date?:string;role?:string;view?:string}>}) {
  if (process.env.NODE_ENV!=="development" && process.env.VERCEL_ENV!=="preview") notFound();
  const {date,role,view}=await searchParams;
  const day=typeof date==="string" && isSunday(date) && date<="2027-01-03"?date:"2026-12-27";
  const roleView=role==="owner" || role==="pastor" || role==="reader"?role:"editor";
  return <main className="main-content"><ReviewDemo key={`${day}-${roleView}-${view}`} day={day} view={roleView} templateView={view === "templates"}/></main>;
}
