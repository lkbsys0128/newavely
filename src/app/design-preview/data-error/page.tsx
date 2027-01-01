import { notFound } from "next/navigation";
import { ErrorPanel } from "@/components/error-panel";

export default async function DataErrorPreview({ searchParams }: {
  searchParams: Promise<{ state?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { state } = await searchParams;
  const code = state === "deleted" ? "account_deleted" : state === "inactive" ? "account_inactive" : "unavailable";
  return <ErrorPanel preview code={code} reference="00000000-0000-4000-8000-000000000001" />;
}
