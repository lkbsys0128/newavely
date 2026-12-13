import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; session?: string }>;
}) {
  if (!spaceEnabled) notFound();
  const { kind, session } = await searchParams;
  return (
    <SpacePage
      viewer={await spaceViewer()}
      view="community"
      kind={kind === "group" || kind === "prayer" || kind === "worship" ? kind : undefined}
      session={session && /^[a-f0-9-]{36}$/.test(session) ? session : undefined}
    />
  );
}
