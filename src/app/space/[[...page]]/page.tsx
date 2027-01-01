import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ page?: string[] }>;
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const [{ page }, { kind }] = await Promise.all([params, searchParams]);
  const path = page ?? [];
  if (
    !spaceEnabled ||
    path.length > 1 ||
    (path.length && !["notes", "attendance", "prayers", "rotations"].includes(path[0]))
  )
    notFound();
  const noteKind = path[0] === "notes" && (kind === "reflection" || kind === "sermon") ? kind : undefined;
  const rotation = path[0] === "rotations" && (kind === "qt" || kind === "prayer") ? kind : undefined;
  return <SpacePage viewer={await spaceViewer()} view={path[0]} kind={rotation} noteKind={noteKind} />;
}
