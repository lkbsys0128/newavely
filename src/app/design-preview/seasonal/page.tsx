import { notFound } from "next/navigation";
import { AuthPanel } from "@/components/auth-panel";

export default function SeasonalPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className="main-content"><AuthPanel /></main>;
}
