import { notFound } from "next/navigation";
import { FeedbackPreview } from "../../design-preview/feedback-preview";

export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const { state } = await searchParams;
  return <main className="main-content management-content">
    <FeedbackPreview member={state === "member" || state === "member-empty"} empty={state === "empty" || state === "member-empty"} />
  </main>;
}
