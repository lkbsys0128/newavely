import { notFound } from "next/navigation";
import { BulletinSyncDemo } from "./sync-demo";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default function Page() {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  return <main className="main-content bulletin-page"><BulletinSyncDemo /></main>;
}
