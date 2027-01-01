import { PreviewContext } from "@/components/preview-context";
import { notFound } from "next/navigation";
import { ConfirmPreview } from "./confirm-preview";

export const metadata = { robots: { index: false, follow: false } };

export default async function SignOutPreview({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const { state } = await searchParams;
  return <main className="main-content">
    <PreviewContext />
    <ConfirmPreview initial={state === "failed" || state === "pending" || state === "done" ? state : "idle"} />
  </main>;
}
