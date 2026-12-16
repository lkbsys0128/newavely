import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ page?: string[] }> }) {
  const path = (await params).page ?? [];
  if (
    !spaceEnabled ||
    path.length > 1 ||
    (path.length && !["notes", "attendance", "prayers"].includes(path[0]))
  )
    notFound();
  return <SpacePage viewer={await spaceViewer()} view={path[0]} />;
}
